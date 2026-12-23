// Paket E2 (Steuerung 4b, Fortschritt): Körperdaten nach 07_Entwicklung §4 (Gruppen, Messstelle, Seite, Bedingung,
// Korrigieren, Ausblenden, nur gleiche Stelle vergleichen, Ausgangswert), Jahresrückblick nach 07_Jahresrueckblick (seit
// Beginn, aktive Ziele mit Stand, eigener Höhepunkt, Wiedereinstieg, Fortschritt in Worten, ohne Bouldern keine Kachel),
// Einzelquelle auf der Übungsseite (Anforderung „Quellen als Dank“), Sprachfeld eigener Übungen, Migration 0013.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cp, mkdtemp, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { unzipSync, strFromU8 } from 'fflate'
import { umgebung, anfrage, anmelden, adminCookie, frischeDb, einstellungen } from './hilfe.js'
import { pool as neuerPool } from '../server/db.js'
import { migrieren } from '../server/migration.js'
import { sicherstellen } from '../server/erster-admin.js'
import { pdfBauen, csvDateien } from '../server/module/export.js'
import { fortschrittWorte, hoehepunktAufloesen, hoehepunktFuer, messReihen, rueckblickDaten, uebungsFortschritt, wiedereinstieg } from '../gemeinsam/auswertung.js'
import { einzelquelle } from '../gemeinsam/quelle.js'

const uuid = () => crypto.randomUUID()
const mw = (art, wert, tag, extra = {}) => ({ id: uuid(), daten: { art, wert, einheit: art === 'gewicht' ? 'kg' : art === 'ruhepuls' ? 'bpm' : art === 'koerperfett' ? '%' : 'cm', gemessen_am: tag + 'T07:00:00Z', notiz: null, stelle: null, seite: null, bedingung: null, ausgeblendet: false, ...extra } })

/** Verlauf mit Einheiten, Übungen, Sätzen und Rückmeldungen: termine [{tag, saetze: [wdh…], last, rm, uebung}] */
function verlauf(termine) {
  const z = { einheit: [], einheit_uebung: [], satz: [], rueckmeldung: [] }
  for (const x of termine) {
    const e = uuid(), u = uuid()
    z.einheit.push({ id: e, daten: { begonnen_am: x.tag + 'T17:00:00Z', quelle: 'frei' } })
    z.einheit_uebung.push({ id: u, daten: { einheit_id: e, uebung_quelle: 'katalog', uebung_id: x.uebung || 'UEB-000100', name: x.name || 'Latzug sitzend', soll: x.soll || {} } })
    x.saetze.forEach((w, i) => z.satz.push({ id: uuid(), daten: { einheit_uebung_id: u, nr: i + 1, wiederholungen: x.dauer ? null : w, dauer_s: x.dauer ? w : null, last_kg: x.last ?? null } }))
    if (x.rm) z.rueckmeldung.push({ id: u, daten: { wert: x.rm } })
  }
  return z
}

test('gemeinsam: Messreihen nur je Stelle und Seite, ohne Ausgeblendete, Ausgangswert, Bedingung', () => {
  const z = { messwert: [
    mw('umfang', 80, '2026-02-01', { stelle: 'Taille' }), mw('umfang', 78.5, '2026-06-01', { stelle: ' taille ' }),
    mw('umfang', 31, '2026-02-01', { stelle: 'Oberarm', seite: 'rechts' }), mw('umfang', 30, '2026-02-01', { stelle: 'Oberarm', seite: 'links' }),
    mw('umfang', 33, '2026-05-01', { stelle: 'Oberarm', seite: 'rechts', bedingung: 'abends' }),
    mw('gewicht', 82, '2026-03-01', { bedingung: 'morgens' }), mw('gewicht', 90, '2026-04-01', { ausgeblendet: true }),
    mw('ruhepuls', 58, '2026-03-01')
  ] }
  const r = messReihen(z, {})
  const je = Object.fromEntries(r.map(x => [x.schluessel, x]))
  assert.equal(r.length, 5, 'Taille, Oberarm links und rechts getrennt, Gewicht, Ruhepuls')
  assert.equal(je['umfang:taille:'].veraenderung, -1.5, 'gleiche Stelle trotz Schreibweise')
  assert.equal(je['umfang:taille:'].stelle, 'taille', 'Schreibweise der jüngsten Messung')
  assert.equal(je['umfang:oberarm:links'].ausgangswert, true)
  assert.equal(je['umfang:oberarm:rechts'].bedingung_abweichend, true)
  assert.equal(je['gewicht::'].punkte.length, 1, 'ausgeblendet zählt nicht')
  assert.equal(je['gewicht::'].ausgangswert, true)
  assert.equal(messReihen(z, { mitAusgeblendeten: true }).find(x => x.art === 'gewicht').punkte.length, 2)
  assert.deepEqual(messReihen(z, { gruppen: ['gewicht'] }).map(x => x.art), ['gewicht'], 'nur eingeschaltete Gruppen')
  assert.deepEqual(messReihen(z, { gruppen: [] }), [], 'ab Werk verborgen')
  assert.deepEqual(messReihen(z, { gruppen: ['weitere'] }).map(x => x.art), ['ruhepuls'])
  // Nur eine Messung im Zeitraum, aber frühere vorhanden: Stand, kein Ausgangswert; seit Beginn getrennt
  const jahr = messReihen(z, { von: '2026-06-01' }).find(x => x.schluessel === 'umfang:taille:')
  assert.deepEqual([jahr.ausgangswert, jahr.start.wert, jahr.seit_start], [false, 80, -1.5])
  assert.equal(messReihen(z, { von: '2026-06-01', vollstaendig: false }).find(x => x.schluessel === 'umfang:taille:').start, null, 'Export ohne frühere Werte: offen')
})

test('gemeinsam: Fortschritt in Worten nur aus vergleichbaren, bestätigten Terminen', () => {
  const z = verlauf([
    { tag: '2025-11-02', saetze: [5, 5], last: 30, rm: 'erledigt' },
    { tag: '2026-05-04', saetze: [6, 6], last: 30, rm: 'erledigt' },
    { tag: '2026-07-01', saetze: [9, 9], last: 30, rm: 'zu_schwer' },
    { tag: '2026-08-01', saetze: [9, 9], last: 35, rm: 'erledigt' },
    { tag: '2026-10-06', saetze: [7, 6], last: 30, rm: 'zu_einfach' },
    { tag: '2026-03-01', saetze: [20], rm: 'erledigt', uebung: 'UEB-000200', name: 'Unterarmstütz', dauer: true },
    { tag: '2026-09-01', saetze: [23], rm: 'erledigt', uebung: 'UEB-000200', name: 'Unterarmstütz', dauer: true },
    { tag: '2026-04-01', saetze: [8], rm: 'erledigt', uebung: 'UEB-000300', name: 'Nur einmal' }
  ])
  const f = uebungsFortschritt(z, { von: '2026-01-01', bis: '2026-12-31' })
  const lat = f.find(x => x.name === 'Latzug sitzend')
  assert.deepEqual([lat.erster.wert, lat.letzter.wert, lat.veraenderung, lat.last_kg, lat.saetze], [12, 13, 1, 30, 2], 'Zu schwer und andere Last zählen nicht')
  assert.deepEqual([lat.start.tag, lat.seit_start], ['2025-11-02', 3], 'seit Beginn: erster vergleichbarer Termin vor dem Zeitraum')
  assert.deepEqual(fortschrittWorte(lat), { schluessel: 'wdh_mehr_eins', werte: { n: '1' } }, '„eine Wiederholung mehr“')
  assert.deepEqual(fortschrittWorte(lat, 'seit_start'), { schluessel: 'wdh_mehr', werte: { n: '3' } })
  const stuetz = f.find(x => x.name === 'Unterarmstütz')
  assert.deepEqual([stuetz.mass, stuetz.veraenderung, fortschrittWorte(stuetz).schluessel], ['dauer_s', 3, 'dauer_mehr'])
  assert.equal(f.find(x => x.name === 'Nur einmal'), undefined, 'ein Termin ohne Veränderung erscheint nicht')
  assert.equal(uebungsFortschritt(z, { von: '2026-01-01', vollstaendig: false }).find(x => x.name === 'Latzug sitzend').start, null, 'ohne frühere Daten kein „seit Beginn“')
  // Senkt ein neuer Katalog die Dosierung, bleibt der frühere Zuwachs belegt, und der neue zählt für sich
  const g = verlauf([['2026-02-01', 12], ['2026-03-01', 14], ['2026-05-01', 6], ['2026-06-01', 8]].map(([tag, w]) => ({ tag, saetze: [w, w], rm: 'erledigt', uebung: 'UEB-000700', name: 'Gesenkt' })))
  g.einheit.forEach((e, i) => { e.daten.katalogstand = i < 2 ? '1.38' : '1.40' })
  const katalog = new Map([['UEB-000700', { coach: { dosierung: {}, dosierung_seit: '1.39' } }]]), gesenkt = (x) => { const w = uebungsFortschritt(x, { katalog })[0]; return w && [w.erster.wert, w.letzter.wert] }
  assert.deepEqual(gesenkt(g), [12, 16]); assert.deepEqual(gesenkt({ ...g, einheit: g.einheit.slice(0, 3) }), [24, 28])
  assert.equal(uebungsFortschritt(g, {})[0], undefined, 'ohne Katalog wie bisher in einer Reihe')
  const h = verlauf([['2026-03-01', 12], ['2026-05-01', 14]].map(([tag, w]) => ({ tag, saetze: [w, w], rm: 'erledigt', uebung: 'UEB-000700', name: 'Eigene' })))
  h.einheit.forEach((e, i) => { e.daten.katalogstand = i ? '1.40' : '1.38' }); assert.deepEqual(gesenkt(h), [24, 28], 'ein Zuwachs über die Änderung hinweg bleibt')
  // Rückgang ist kein „besser“; nur die drei Knöpfe (ohne Sätze): Umfang aus dem Soll; andere Pause: nicht vergleichbar
  const r2 = verlauf([
    { tag: '2026-02-01', saetze: [7, 6], rm: 'erledigt', uebung: 'UEB-000400', name: 'Rückgang' }, { tag: '2026-03-01', saetze: [6, 5], rm: 'erledigt', uebung: 'UEB-000400', name: 'Rückgang' },
    { tag: '2026-02-01', saetze: [], soll: { saetze: 3, wiederholungen: 8, pause_s: 90 }, rm: 'erledigt', uebung: 'UEB-000500', name: 'Knöpfe' },
    { tag: '2026-04-01', saetze: [], soll: { saetze: 3, wiederholungen: 10, pause_s: 90 }, rm: 'zu_einfach', uebung: 'UEB-000500', name: 'Knöpfe' },
    { tag: '2026-02-01', saetze: [20], soll: { pause_s: 60 }, dauer: true, rm: 'erledigt', uebung: 'UEB-000600', name: 'Hang' },
    { tag: '2026-04-01', saetze: [25], soll: { pause_s: 120 }, dauer: true, rm: 'erledigt', uebung: 'UEB-000600', name: 'Hang' }])
  const f2 = uebungsFortschritt(r2, {})
  assert.equal(f2.find(x => x.name === 'Rückgang'), undefined)
  assert.deepEqual(f2.find(x => x.name === 'Knöpfe') && [f2.find(x => x.name === 'Knöpfe').erster.wert, f2.find(x => x.name === 'Knöpfe').letzter.wert], [24, 30])
  assert.equal(f2.find(x => x.name === 'Hang'), undefined, 'andere Pausenvorgabe')
  assert.equal(fortschrittWorte({ mass: 'wdh', veraenderung: -2 }).schluessel, 'wdh_weniger')
  assert.equal(fortschrittWorte({ mass: 'wdh', veraenderung: 0 }), null)
})

test('gemeinsam: Rückblick mit Wiedereinstieg, Zielstand, Boulderbezug und Höhepunkt', () => {
  const z = verlauf([{ tag: '2026-02-01', saetze: [5], rm: 'erledigt' }, { tag: '2026-09-10', saetze: [5], rm: 'zu_schwer' }, { tag: '2026-09-20', saetze: [6], rm: 'erledigt' }])
  z.ziel = [{ id: 'z1', daten: { art: 'kraft', text: 'Zehn Klimmzüge', rang: 1, aktiv: true, abschluss: null, beobachtung: 'zehn saubere', erfolge: [{ am: '2026-06-01T10:00:00Z', kriterium: 'fünf saubere' }] } },
    { id: 'z2', daten: { art: 'beweglichkeit', text: null, rang: 2, aktiv: true, abschluss: null, beobachtung: null } }]
  z.sporttag = []
  z.profil = [{ id: 'p', daten: { bouldern: null, hoehepunkte: { 2026: { art: 'eigener', text: 'Erster Überhang' } } } }]
  // Ohne bestätigte Pause kein Wiedereinstieg, auch nicht nach der langen Lücke von Februar bis September
  assert.equal(wiedereinstieg(z, {}), null)
  z.coach_zustand = [{ id: 'c', daten: { schluessel: 'abschnitt', daten: { ab: '2026-09-01T08:00:00Z' } } }]
  assert.equal(wiedereinstieg(z, {}).tag, '2026-09-10', 'erste Einheit mit Rückmeldung nach der Pause (auch Zu schwer)')
  assert.equal(wiedereinstieg(z, { von: '2026-09-15' }), null, 'nur im Zeitraum')
  assert.equal(wiedereinstieg(z, { von: '2026-08-25', vollstaendig: false }).tag, '2026-09-10', 'Pause im Zeitraum: belegbar')
  assert.equal(wiedereinstieg(z, { von: '2026-09-05', vollstaendig: false }), null, 'Pause vor dem gelesenen Zeitraum: nicht belegbar')
  assert.equal(wiedereinstieg(z, { von: '2026-08-01', bis: '2026-08-31', vollstaendig: false }), null)
  const r = rueckblickDaten(z, { von: '2026-01-01', bis: '2026-12-31' })
  assert.deepEqual(r.aktive_ziele.map(g => [g.kriterium, g.stand?.am ?? null]), [['zehn saubere', '2026-06-01'], [null, null]], 'Kriterium getrennt; Stand nur aus einem datierten Erfolg')
  assert.deepEqual(r.erreichte_ziele.map(g => [g.id, g.kriterium]), [['z1', 'fünf saubere']], 'Erfolg eines beibehaltenen Ziels bleibt')
  assert.equal(r.boulderbezug, false, 'ohne Bouldern keine Boulderkachel')
  z.profil[0].daten.bouldern = true
  assert.equal(rueckblickDaten(z, {}).boulderbezug, true)
  z.profil[0].daten.bouldern = false
  z.sporttag = [{ id: 's', daten: { art: 'bouldern', status: 'stattgefunden', datum: '2026-05-05' } }]
  assert.equal(rueckblickDaten(z, {}).boulderbezug, true, 'eingetragener Bouldertag zählt')
  assert.equal(r.wiedereinstieg.tag, '2026-09-10')
  assert.deepEqual(hoehepunktFuer(z, { von: '2026-01-01', heute: '2026-12-21' }), { jahr: '2026', art: 'eigener', text: 'Erster Überhang' })
  assert.equal(hoehepunktFuer(z, { von: '2025-06-01', heute: '2026-12-21' }), null, 'Zeitraum über zwei Jahre')
  assert.equal(hoehepunktFuer(z, { bis: '2026-12-31', heute: '2026-12-21' }), null, 'ohne Beginn')
  // Höhepunkt mit Bezug: aufgelöst aus dem aktuellen Stand; fehlt der Bezug, kein Höhepunkt
  assert.equal(hoehepunktAufloesen({ art: 'wiedereinstieg', ref: '2026-09-10' }, r).wiedereinstieg.tag, '2026-09-10')
  assert.equal(hoehepunktAufloesen({ art: 'ziel', ref: r.erreichte_ziele[0].ref }, r).ziel.id, 'z1')
  assert.equal(hoehepunktAufloesen({ art: 'uebung', ref: 'katalog:UEB-999999' }, r), null)
  assert.equal(hoehepunktAufloesen({ art: 'wiedereinstieg', ref: '2026-01-01' }, r), null)
  assert.equal(hoehepunktFuer(z, { heute: '2026-12-21' }), null, 'alles')
})

test('gemeinsam: Einzelquelle nur mit eigenem Beitrag, nie für Grundübungen', () => {
  const buch = { id: 'Q-0001', titel: 'Fit ohne Geräte', urheber: 'M. Lauren', ausgabe: 'riva 2011', druckseite: null, pdf_von: 50, originalname: 'Schaukelstuhl', stelle: '11 · Druckübungen', datei: null }
  const web = { id: 'Q-0004', kapitel: 'How to Use a SlackBoard', stelle: 'Erste Einheit', url: 'https://gibbon.com/blogs/guides/x', originalname: null }
  const u = (zuordnung, quelle, name = 'Schaukelstuhl im Stütz', grunduebung = 'Liegestütz') => ({ name, quelle, ordnung: { zuordnung, grunduebung } })
  assert.deepEqual(einzelquelle(u('Lernschritt', buch)), { werk: 'Fit ohne Geräte', urheber: 'M. Lauren', ausgabe: 'riva 2011', stelle: 'Schaukelstuhl', seite: null, pdfSeite: 50, url: null, anbieter: null })
  assert.deepEqual([einzelquelle(u('Lernschritt', { ...buch, druckseite: 48 })).seite, einzelquelle(u('Lernschritt', { ...buch, druckseite: 48 })).pdfSeite], [48, null], 'gedruckte Seite hat Vorrang')
  const w = einzelquelle(u('Lernschritt', web))
  assert.deepEqual([w.werk, w.anbieter, w.url, w.stelle], ['How to Use a SlackBoard', 'gibbon.com', web.url, 'Erste Einheit'])
  assert.equal(einzelquelle(u('Grundform am Gerät', buch)), null, 'Grundform: allgemein bekannt')
  assert.equal(einzelquelle(u('Variante', buch)), null, 'Varianten ohne Quelle')
  assert.equal(einzelquelle(u('Griff oder Stand', buch)), null, 'bloße Griffvariante')
  assert.equal(einzelquelle(u('Lernschritt', buch, 'Klimmzug', 'Klimmzug')), null, 'heißt wie die Grundübung')
  assert.equal(einzelquelle(u('Lernschritt', { ...web, url: 'javascript:alert(1)' })), null, 'nur https-Links')
  assert.equal(einzelquelle(u('Lernschritt', { ...buch, titel: undefined })), null, 'ohne Werk nichts zu nennen')
  assert.equal(einzelquelle({ name: 'x' }), null)
})

test('Server: Körperdaten, Höhepunkt, Sprache eigener Übungen, Export', async (t) => {
  const { app, pool, ende } = await umgebung()
  t.after(ende)
  const admin = await adminCookie(app)
  const r0 = await anfrage(app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name: 'mia', anzeigename: 'Mia' } })
  const c0 = await anmelden(app, 'mia', r0.json.passwort)
  const mia = { id: r0.json.benutzer.id, cookie: (await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: c0, daten: { alt: r0.json.passwort, neu: 'Training-Passwort-9' } })).cookie }
  const ab = async (aenderungen) => { const r = await anfrage(app, 'POST', '/api/v1/abgleich', { cookie: mia.cookie, daten: { seit: 0, aenderungen } }); assert.equal(r.status, 200, r.body); return r.json }
  const eins = async (e) => (await ab([e])).ergebnisse[0]
  const m = (daten) => ({ art: 'umfang', wert: 80, einheit: 'cm', gemessen_am: '2026-03-01T07:00:00Z', notiz: null, ...daten })

  await t.test('Messwerte: Stelle Pflicht bei Umfang, Seite nur bei Umfang, alte Arten werden gewandelt', async () => {
    assert.deepEqual((await anfrage(app, 'GET', '/api/v1/messarten', { cookie: mia.cookie })).json, { gewicht: 'kg', umfang: 'cm', koerperfett: '%', ruhepuls: 'bpm' })
    assert.equal((await eins({ tabelle: 'messwert', id: uuid(), daten: m({}) })).fehler, 'abgleich.schema', 'Umfang ohne Stelle')
    assert.equal((await eins({ tabelle: 'messwert', id: uuid(), daten: m({ stelle: '   ' }) })).fehler, 'abgleich.schema', 'nur Leerzeichen')
    assert.equal((await eins({ tabelle: 'messwert', id: uuid(), daten: { ...m({ art: 'gewicht', einheit: 'kg', seite: 'links' }) } })).fehler, 'abgleich.schema', 'Seite beim Gewicht')
    assert.equal((await eins({ tabelle: 'messwert', id: uuid(), daten: { ...m({ art: 'gewicht', einheit: 'kg', stelle: 'Bauch' }) } })).fehler, 'abgleich.schema', 'Stelle beim Gewicht')
    const ok = await eins({ tabelle: 'messwert', id: uuid(), daten: m({ stelle: '  Oberarm   Mitte ', seite: 'rechts', bedingung: 'entspannt', ausgeblendet: false }) })
    assert.equal(ok.status, 'ok')
    assert.deepEqual([ok.zeile.daten.stelle, ok.zeile.daten.seite, ok.zeile.daten.bedingung], ['Oberarm Mitte', 'rechts', 'entspannt'])
    // verbundene App oder alter App-Stand: alte Art ohne die neuen Felder
    assert.equal((await eins({ tabelle: 'messwert', id: uuid(), daten: { art: 'constructor', wert: 1, einheit: 'cm', gemessen_am: '2026-03-02T07:00:00Z', notiz: null } })).fehler, 'abgleich.schema', 'keine Prototyp-Schlüssel')
    const alt = await eins({ tabelle: 'messwert', id: uuid(), daten: { art: 'umfang_taille', wert: 81, einheit: 'cm', gemessen_am: '2026-03-02T07:00:00Z', notiz: null } })
    assert.deepEqual([alt.status, alt.zeile.daten.art, alt.zeile.daten.stelle, alt.zeile.daten.ausgeblendet], ['ok', 'umfang', 'Taille', false])
    // Korrigieren und Ausblenden ohne die neuen Felder lässt sie unverändert (ältere App)
    const id = ok.zeile.id
    const aus = await eins({ tabelle: 'messwert', id, version_basis: 1, daten: { ...ok.zeile.daten, ausgeblendet: true } })
    assert.equal(aus.zeile.daten.ausgeblendet, true)
    const { stelle, seite, bedingung, ausgeblendet, ...ohne } = aus.zeile.daten
    const k = await eins({ tabelle: 'messwert', id, version_basis: 2, daten: { ...ohne, wert: 31.5 } })
    assert.deepEqual([k.zeile.daten.wert, k.zeile.daten.stelle, k.zeile.daten.ausgeblendet], [31.5, 'Oberarm Mitte', true])
  })

  await t.test('Profil: Gruppen und Höhepunkte mit Schema, ältere App behält sie', async () => {
    const p = { geburtsjahr: null, groesse_cm: null, erfahrung: null, bouldern: null, einschraenkungen: [], beschwerden: [], auflagen: [], notiz: null }
    assert.equal((await eins({ tabelle: 'profil', id: mia.id, daten: { ...p, messwerte: ['gewicht', 'blutdruck'] } })).fehler, 'abgleich.schema')
    assert.equal((await eins({ tabelle: 'profil', id: mia.id, daten: { ...p, hoehepunkte: { 26: { art: 'eigener', text: 'x' } } } })).fehler, 'abgleich.schema', 'Jahr vierstellig')
    assert.equal((await eins({ tabelle: 'profil', id: mia.id, daten: { ...p, hoehepunkte: { 2026: { art: 'eigener', text: ' ' } } } })).fehler, 'abgleich.schema', 'Text nötig')
    assert.equal((await eins({ tabelle: 'profil', id: mia.id, daten: { ...p, hoehepunkte: { 2026: { art: 'uebung' } } } })).fehler, 'abgleich.schema', 'Bezug nötig')
    const neu = await eins({ tabelle: 'profil', id: mia.id, daten: { ...p, messwerte: ['umfang', 'gewicht'], hoehepunkte: { 2026: { art: 'uebung', ref: 'katalog:UEB-000100' }, 2025: { art: 'eigener', text: 'Erster Überhang' } } } })
    assert.equal(neu.status, 'ok')
    const alt = await eins({ tabelle: 'profil', id: mia.id, version_basis: 1, daten: { ...p, notiz: 'neu' } })
    assert.deepEqual([alt.zeile.daten.notiz, alt.zeile.daten.messwerte, alt.zeile.daten.hoehepunkte[2026].art], ['neu', ['umfang', 'gewicht'], 'uebung'])
  })

  await t.test('Eigene Übung: Sprache de als Voreinstellung, Muster geprüft', async () => {
    const u = { name: 'Handtuchrudern', status: 'privat', muskeln_primaer: [], muskeln_sekundaer: [], funktionen: [], orte: [], daten: { art: 'kraft', seite: 'beidseitig', phasen: [] } }
    const ohne = await eins({ tabelle: 'eigene_uebung', id: uuid(), daten: u })
    assert.equal(ohne.zeile.daten.daten.sprache, 'de')
    assert.equal((await eins({ tabelle: 'eigene_uebung', id: uuid(), daten: { ...u, daten: { ...u.daten, sprache: 'Deutsch!' } } })).fehler, 'abgleich.schema')
    const en = await eins({ tabelle: 'eigene_uebung', id: uuid(), daten: { ...u, daten: { ...u.daten, sprache: 'en' } } })
    assert.equal(en.zeile.daten.daten.sprache, 'en')
    assert.equal((await anfrage(app, 'GET', '/api/v1/eigene/' + ohne.zeile.id, { cookie: mia.cookie })).json.uebung.sprache, 'de')
  })

  await t.test('Export: CSV mit allen Feldern, PDF nur sichtbare Körperdaten', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/v1/export/csv?bereiche=profil,eigene&zone=Europe/Berlin', headers: { cookie: mia.cookie } })
    assert.equal(r.statusCode, 200, r.body)
    const d = unzipSync(new Uint8Array(r.rawPayload))
    const mess = strFromU8(d['messwerte.csv'])
    assert.match(mess, /Umfang;31,5;cm;Oberarm Mitte;rechts;entspannt;ja;/, 'ausgeblendet steht im eigenen Export')
    assert.match(mess, /Umfang;81;cm;Taille;;;nein;/)
    assert.match(strFromU8(d['profil.csv']), /Gewicht, Umfänge;2025: Erster Überhang/)
    assert.match(strFromU8(d['eigene_uebungen.csv']), /Handtuchrudern;privat;.*;en\r\n/)
    const pdf = await app.inject({ method: 'GET', url: '/api/v1/export/pdf?koerperdaten=ja&von=2026-01-01&zone=Europe/Berlin', headers: { cookie: mia.cookie } })
    assert.equal(pdf.statusCode, 200, pdf.body)
    assert.equal(pdf.rawPayload.subarray(0, 4).toString(), '%PDF')
  })
  void pool
})

test('Export-Bausteine: PDF und CSV mit Rückblick, Höhepunkt und Körperdaten ohne Fehler', async () => {
  const z = { ...verlauf([{ tag: '2026-02-01', saetze: [5, 5], last: 30, rm: 'erledigt' }, { tag: '2026-06-01', saetze: [6, 5], last: 30, rm: 'erledigt' }]),
    messwert: [mw('gewicht', 80, '2026-02-01'), mw('umfang', 70, '2026-02-01', { stelle: 'Taille' }), mw('umfang', 69, '2026-06-01', { stelle: 'Taille', bedingung: 'morgens' }), mw('ruhepuls', 60, '2026-02-01', { ausgeblendet: true })],
    profil: [{ id: 'p', daten: { messwerte: ['umfang'], hoehepunkte: { 2026: { art: 'eigener', text: 'Erster Überhang' } }, bouldern: false, einschraenkungen: [], beschwerden: [], auflagen: [] } }],
    ziel: [{ id: 'z', daten: { art: 'kraft', text: 'Zehn Klimmzüge', rang: 1, aktiv: true, abschluss: null, beobachtung: 'sechs' } }],
    sporttag: [], test_ergebnis: [], vorlage: [], eigene_uebung: [],
    coach_zustand: [{ id: 'c', daten: { schluessel: 'abschnitt', daten: { ab: '2026-01-15T00:00:00Z' } } }] }
  const pdf = await pdfBauen(z, { name: 'Test', von: '2026-01-01', bis: null, zone: 'Europe/Berlin', koerperdaten: true })
  assert.equal(pdf.subarray(0, 4).toString(), '%PDF')
  assert.ok(pdf.length > 5000)
  const f = csvDateien(z, { bereiche: ['profil'], von: null, bis: null, zone: 'Europe/Berlin' })
  assert.match(strFromU8(f['messwerte.csv']), /Ruhepuls;60;bpm;;;;ja;/)
})

test('Migration 0013: alte Umfänge werden Stellen, Gruppen mit vorhandenen Werten an, Sprache de', async (t) => {
  const db = await frischeDb()
  const e = await einstellungen(db.name)
  const pool = neuerPool(e.db)
  t.after(async () => { await pool.end(); await db.loeschen() })
  const quelle = fileURLToPath(new URL('../server/migrationen/', import.meta.url))
  const vorher = await mkdtemp(join(tmpdir(), 'ks-mig-e2-'))
  for (const n of (await readdir(quelle)).filter(n => n < '0013')) await cp(join(quelle, n), join(vorher, n))
  await migrieren(pool, { ordner: vorher })
  await sicherstellen(pool, e, () => {})
  const { rows: [b] } = await pool.query(`SELECT id FROM benutzer WHERE name = 'chef'`)
  const id = () => crypto.randomUUID()
  await pool.query(`INSERT INTO messwert (id, benutzer_id, art, wert, einheit, gemessen_am) VALUES ($1, $4, 'umfang_oberarm', 31, 'cm', now()), ($2, $4, 'ruhepuls', 58, 'bpm', now()), ($3, $4, 'umfang_taille', 80, 'cm', now())`, [id(), id(), id(), b.id])
  await pool.query(`INSERT INTO eigene_uebung (id, benutzer_id, name, daten) VALUES ($1, $2, 'Alt', '{"art": "kraft"}')`, [id(), b.id])
  await pool.query(`INSERT INTO profil (id, benutzer_id, notiz) VALUES ($1, $1, 'bleibt')`, [b.id])
  await pool.query(`INSERT INTO messwert (id, benutzer_id, art, wert, einheit, gemessen_am, geloescht_am) VALUES ($1, $2, 'gewicht', 70, 'kg', now(), now())`, [id(), b.id])
  await migrieren(pool)
  const { rows: mess } = await pool.query('SELECT art, stelle, seite, ausgeblendet, version FROM messwert WHERE geloescht_am IS NULL ORDER BY wert')
  assert.deepEqual(mess.map(x => [x.art, x.stelle, x.ausgeblendet]), [['umfang', 'Oberarm', false], ['ruhepuls', null, false], ['umfang', 'Taille', false]])
  assert.ok(mess.filter(x => x.art === 'umfang').every(x => x.version === 2), 'neue Version, damit die Geräte es bekommen')
  const { rows: [p] } = await pool.query('SELECT messwerte, hoehepunkte, notiz FROM profil WHERE id = $1', [b.id])
  assert.deepEqual([p.messwerte, p.hoehepunkte, p.notiz], [['umfang', 'weitere'], {}, 'bleibt'], 'vorhandenes Profil: Gruppen der vorhandenen Werte (ohne gelöschte), Rest bleibt')
  assert.deepEqual((await pool.query('SELECT daten, version FROM eigene_uebung')).rows.map(x => [x.daten.sprache, x.version]), [[undefined, 1]], 'eigene Übungen unverändert (Sprache gilt als de)')
  await assert.rejects(pool.query(`INSERT INTO messwert (id, benutzer_id, art, wert, einheit, gemessen_am) VALUES ($1, $2, 'umfang', 1, 'cm', now())`, [id(), b.id]), /messwert_stelle/)
})
