// Gestrichene Übungen (Liste „Ausgeschlossen“ im Katalog) sind ganz aus der App: nicht in Liste, Suche, Direktlink, Offline-Daten, Coach,
// eigenen Einheiten, Zielen und Unterzielen. Was mit ihnen trainiert wurde, bleibt samt Namen und Belastung erhalten.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { strFromU8, unzipSync } from 'fflate'
import { umgebung, anfrage, anmelden, adminCookie, geprueft } from './hilfe.js'
import { importieren, ohneGestrichene } from '../server/katalog/import.js'
import { coachUebersicht } from '../server/module/coach.js'
import { UEBUNG_BOARD } from '../gemeinsam/board.js'
import * as C from '../gemeinsam/coach/index.js'

const uuid = () => crypto.randomUUID(), ZONE = 'Europe/Berlin'
const eintrag = (id, name, extra = {}) => geprueft({
  id, name, level: 2, technik: 1, seite: 'Beidseitig gleichzeitig', art: 'Kraft', start: 'Start', version: { aufgenommen: '1.0', geaendert: '1.0' },
  muskeln: { primaer: ['latissimus'], sekundaer: [], stabilisierend: [] }, sicherheit: { pruefung: 'NICHT_BEWERTET' },
  umgebung: { geraet: 'none', keller: 'Grundsätzlich möglich', garten: 'Grundsätzlich möglich', ort_moeglich: ['drinnen'], bank: null },
  phasen: [], verbindungen: [], ordnung: { grund_id: 'GRU-027', grunduebung: 'Rudern', bereich: 'Ziehen', variante: 'V', liste: 'Auswahl', reihenfolge: Number(id.slice(4)) }, ...extra
}, {})
const SATZ = (einheit_uebung_id, erledigt_am) => ({ einheit_uebung_id, nr: 1, seite: null, wiederholungen: 8, last_kg: 20, dauer_s: null, strecke_m: null, erledigt_am })
const BLEIBT = 'UEB-000001', WEG = 'UEB-000002', DRITTE = 'UEB-000003'
const schritt = (ausgang, ziel) => ({ ziel, typ: 'PROGRESSION', grund: 'x', lernschritt: { ausgang, ziel } })
const vorher = () => [eintrag(BLEIBT, 'Rudern vorgebeugt', { alternative: WEG, verbindungen: [schritt(BLEIBT, WEG), schritt(BLEIBT, DRITTE)] }), eintrag(WEG, 'Rudern von Ablagen', { alternative: BLEIBT }), eintrag(DRITTE, 'Rudern einarmig', { ergaenzung: WEG })]
/** Wie im Katalog: Liste und Grund, ohne die Felder der fachlichen Prüfung. */
const nachher = () => vorher().map(e => {
  if (e.id !== WEG) return e
  const { belastung: _b, dosierung: _d, vergleichsgruppe: _v, ...rest } = /** @type {any} */ (e)
  return { ...rest, sicherheit: { pruefung: 'NICHT_BEWERTET' }, ordnung: { ...e.ordnung, liste: 'Ausgeschlossen', grund: 'Ablage fehlt' }, umgebung: { ...e.umgebung, keller: 'Gesperrt', garten: 'Gesperrt', ort_moeglich: [] } }
})
const gruppen = (liste) => [{ id: 'GRU-027', name: 'Rudern', bereich: 'Ziehen', leitfassung: BLEIBT, varianten: [{ id: 'GRU-027-V01', nachweise: liste.map(e => ({ id: e.id, liste: e.ordnung.liste })) }] }]
async function katalog(liste, version) {
  const o = await mkdtemp(join(tmpdir(), 'ks-weg-kat-'))
  await writeFile(join(o, 'Katalog.json'), JSON.stringify(liste))
  await writeFile(join(o, 'Grunduebungen.json'), JSON.stringify({ version, stand: '2026-12-24', grunduebungen: gruppen(liste), archiv: [] }))
  await writeFile(join(o, 'Begriffe.json'), JSON.stringify({ muskel: { latissimus: 'Latissimus' } }))
  return o
}

test('Einlesen: ohne gestrichene Ausführungen und ohne Verweise auf sie; der Rest bleibt gleich', () => {
  const liste = nachher(), r = ohneGestrichene(liste, { version: '1.1', grunduebungen: gruppen(liste) })
  assert.deepEqual([...r.weg], [WEG]); assert.deepEqual(r.katalog.map(e => e.id), [BLEIBT, DRITTE])
  assert.equal(r.katalog[0].alternative, null); assert.equal(r.katalog[1].ergaenzung, null)
  assert.deepEqual(r.katalog[0].verbindungen, [schritt(BLEIBT, DRITTE)]); assert.deepEqual(r.grund.grunduebungen[0].varianten[0].nachweise.map(n => n.id), [BLEIBT, DRITTE])
  assert.deepEqual({ ...r.katalog[0], alternative: WEG, verbindungen: liste[0].verbindungen }, liste[0]); assert.ok(!JSON.stringify(r).includes(`"${WEG}"`))
  const ohne = ohneGestrichene(vorher(), { grunduebungen: [] }); assert.equal(ohne.weg.size, 0); assert.deepEqual(ohne.katalog, vorher())
})

test('Update mit einer gestrichenen Übung: überall weg, der aufgezeichnete Verlauf bleibt', async (t) => {
  const u = await umgebung({}, { katalog: await katalog(vorher(), '1.0') })
  t.after(() => u.ende())
  const { app, pool } = u, admin = await adminCookie(app)
  const neu = (await anfrage(app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name: 'anna', anzeigename: 'Anna' } })).json, c0 = await anmelden(app, 'anna', neu.passwort)
  const cookie = (await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: c0, daten: { alt: neu.passwort, neu: 'Training-Passwort-9' } })).cookie
  const hole = async (pfad, wer = cookie) => (await anfrage(app, 'GET', '/api/v1' + pfad, { cookie: wer })), ab = async (aenderungen) => (await anfrage(app, 'POST', '/api/v1/abgleich', { cookie, daten: { seit: 0, aenderungen } })).json
  const planen = async (daten) => (await anfrage(app, 'POST', '/api/v1/coach/vorschlag', { cookie, daten: { zone: ZONE, aktion: 'vorschlag', minuten: 30, ...daten } })).json.entscheidung.daten
  // Vor dem Update: trainiert, Favorit, Zielübung, aktives Unterziel, vom Admin angepasst
  const e = uuid(), eu = uuid(), satz = uuid(), beginn = new Date(Date.now() - 5 * 86400000).toISOString(), ende = new Date(Date.now() - 5 * 86400000 + 1800000).toISOString()
  const r = await ab([
    { tabelle: 'einheit', id: e, daten: { quelle: 'frei', vorlage_id: null, vorlage_version: null, name: 'Montag', ort_id: null, begonnen_am: beginn, beendet_am: ende, regelversion: null, katalogstand: '1.0', notiz: null } },
    { tabelle: 'einheit_uebung', id: eu, daten: { einheit_id: e, reihenfolge: 0, uebung_quelle: 'katalog', uebung_id: WEG, uebung_version: null, name: 'Rudern von Ablagen', soll: { saetze: 1, wiederholungen: 8 }, notiz: null } },
    { tabelle: 'satz', id: satz, daten: SATZ(eu, beginn) },
    { tabelle: 'ziel', id: uuid(), daten: { art: 'kraft', text: null, beobachtung: null, fokus: [], rang: 1, aktiv: true, abschluss: null, uebung_id: WEG } },
    { tabelle: 'unterziel', id: uuid(), daten: { uebung_id: WEG, name: 'Rudern von Ablagen', wiederholungen: 10, dauer_s: null, last_kg: null, rang: 1, aktiviert_am: beginn, geschafft_am: null, koennen: {} } }])
  assert.deepEqual(r.ergebnisse.map(x => [x.status, x.fehler]), Array(5).fill(['ok', undefined]))
  assert.equal((await anfrage(app, 'PUT', '/api/v1/katalog/anpassungen/' + WEG, { cookie: admin, daten: { daten: { name: 'Rudern (Haus)' } } })).status, 200)
  assert.equal((await hole('/katalog/uebungen/' + WEG)).status, 200); assert.equal((await planen()).art, 'VORSCHLAG')
  const belastung = (await app.katalogBestand.liste()).find(x => x.id === WEG).coach

  const im = await importieren(pool, await katalog(nachher(), '1.1')); app.katalogBestand.ungueltig()
  assert.deepEqual([im.version, im.neu, im.entfallen, im.konflikte], ['1.1', 0, 1, 0])

  await t.test('Liste, Suche, Filter, Direktlink und Stand, auch für Admins', async () => {
    for (const wer of [cookie, admin]) {
      for (const q of ['status=alle', 'status=alle&q=Ablagen', 'status=alle&q=Haus', 'status=alle&ausgeblendete=true', 'status=nicht_in_auswahl', 'status=alle&bereich=Ziehen'])
        assert.ok(!(await hole('/katalog/uebungen?' + q, wer)).json.uebungen.some(x => x.id === WEG), q)
      assert.equal((await hole('/katalog/uebungen/' + WEG, wer)).status, 404)
    }
    assert.equal((await anfrage(app, 'PUT', '/api/v1/katalog/anpassungen/' + WEG, { cookie: admin, daten: { ausgeblendet: false } })).status, 404)
    const stand = (await hole('/katalog/stand', admin)).json; assert.deepEqual([stand.im_image, stand.angepasst, stand.konflikte], [2, 0, 0]); assert.deepEqual((await hole('/katalog/konflikte', admin)).json, [])
    // Auch die ganzen Angaben der bleibenden nennen sie nicht mehr
    for (const id of [BLEIBT, DRITTE]) assert.ok(!(await hole('/katalog/uebungen/' + id)).body.includes(WEG), id)
  })

  await t.test('Offline: in keinem Block und nicht in der Übersicht; nur Kennung und Belastung für den Verlauf, ohne Namen', async () => {
    const ix = (await hole('/offline')).json, ue = (await anfrage(app, 'GET', ix.katalog.uebersicht, { cookie })).json
    assert.ok(![...ix.verfuegbar, ...ix.nicht_gewaehlt, ...Object.values(ix.verfuegbar_je_ort).flat()].includes(WEG)); assert.deepEqual(ue.uebungen.map(x => x.id), [BLEIBT, DRITTE])
    assert.ok(!JSON.stringify(ue.uebungen).includes(WEG), 'auch nicht als Lernschritt')
    for (const b of ix.katalog.bloecke) assert.ok(!(await anfrage(app, 'GET', b, { cookie })).body.includes(WEG))
    const w = ue.weitere.find(x => x.id === WEG); assert.equal(w.entfallen, true); assert.equal(w.name, undefined); assert.deepEqual(w.merkmale.last, belastung.last)
  })

  await t.test('Coach: kein Vorschlag, kein Weg zur Zielübung und zum Unterziel; das Hauptziel läuft weiter', async () => {
    const d = (await planen()).daten; assert.ok(d.einheit.uebungen.length > 0); assert.ok(!d.einheit.uebungen.some(b => b.uebung_id === WEG || b.zielweg || b.unterziel)); assert.equal(d.unterziel.dabei, false)
    assert.ok(!JSON.stringify(d.einheit).includes(WEG))
  })

  await t.test('Verlauf: Einheit, Name und Satz bleiben und lassen sich weiter ändern und ausführen', async () => {
    const z = (await ab([])).aenderungen, x = z.find(y => y.id === eu); assert.equal(x.daten.name, 'Rudern von Ablagen'); assert.ok(z.some(y => y.id === e) && z.some(y => y.id === satz))
    assert.equal((await ab([{ tabelle: 'einheit_uebung', id: eu, version_basis: x.version, daten: { ...x.daten, notiz: 'ging gut' } }])).ergebnisse[0].status, 'ok')
    const zip = unzipSync((await app.inject({ url: '/api/v1/export/csv', headers: { cookie } })).rawPayload); assert.ok(Object.values(zip).some(f => strFromU8(f).includes('Rudern von Ablagen')))
    const { rows: [k] } = await pool.query('SELECT im_image, daten FROM katalog_uebung WHERE id = $1', [WEG]); assert.equal(k.im_image, false); assert.ok(k.daten.belastung.length > 0, 'die letzten geprüften Angaben bleiben für die Erholung')
    const coach = coachUebersicht(await app.katalogBestand.liste()).find(y => y.id === WEG); assert.deepEqual([coach.waehlbar, coach.entfallen], [false, true])
  })

  await t.test('Kommt die Übung in einem späteren Katalog zurück, ist sie wieder da', async () => {
    const zurueck = await importieren(pool, await katalog(vorher(), '1.2')); app.katalogBestand.ungueltig()
    assert.equal(zurueck.entfallen, 0); assert.equal((await hole('/katalog/uebungen/' + WEG)).json.uebung.name, 'Rudern (Haus)')
  })
})

test('Eigene Einheiten: Ein Block mit einer gestrichenen Übung startet nicht; eine eben angelegte eigene Übung ist nur ein Hinweis', () => {
  const zeile = (d, mehr) => ({ id: d.id, name: d.name, grund_id: 'GRU-027', level: 2, muskeln_primaer: ['latissimus'], muskeln_sekundaer: [], coach: C.coachMerkmale(d), waehlbar: true, ...mehr })
  const [a, b] = vorher(), eigene = uuid(), jetzt = '2026-12-24T10:00:00.000Z', uebungen = [zeile(a, {}), { ...zeile(b, { waehlbar: false, entfallen: true }), name: undefined }]
  const pruefen = (liste, ids) => C.entscheide({ aktion: 'vorschlag', jetzt, zone: ZONE, minuten: 40, profil: { bouldern: false, erfahrung: 'etwas' }, ziele: [], sporttage: [], einheiten: [], tests: [], katalog: { version: '1.1', uebungen: liste }, verfuegbar: [a.id], pruefen: ids })
  // Neue Installation (gar nicht im Katalog) und vorhandene (nur noch für den Verlauf)
  for (const liste of [uebungen, uebungen.slice(0, 1)]) {
    const { eignung, pruefung } = pruefen(liste, [BLEIBT, WEG, eigene])
    assert.deepEqual([eignung[BLEIBT].sperrt, eignung[WEG].sperrt, eignung[WEG].grund.schluessel], [false, true, 'einheiten.eignung.entfallen']); assert.equal(pruefung[WEG], false)
    assert.deepEqual([eignung[eigene].sperrt, eignung[eigene].hinweise[0].schluessel], [false, 'einheiten.eignung.unbekannt'])
  }
  const block = (uebung_quelle, uebung_id) => ({ art: 'uebung', uebung_quelle, uebung_id }), v = C.vorlagePruefen({ bloecke: [block('katalog', BLEIBT), block('katalog', WEG), block('eigene', eigene)] }, { katalog: new Map([[BLEIBT, uebungen[0]]]), verfuegbar: new Set([BLEIBT]) })
  assert.deepEqual(v.bloecke.map(x => x.status), ['ok', 'entfallen', 'unbekannt']); assert.equal(v.start_moeglich, false)
  assert.equal(C.zielweg(WEG, { uebungen, zone: ZONE }), null); assert.ok(C.zielweg(BLEIBT, { uebungen, zone: ZONE }))
  assert.equal(C.unterzielWeg({ uebung_id: WEG, wiederholungen: 10 }, { uebungen: new Map(uebungen.map(x => [x.id, x])), einheiten: [], zone: ZONE, geht: () => true, weg: () => null }), null)
})

const echt = fileURLToPath(new URL('../katalog/', import.meta.url)), ohneKatalog = !existsSync(echt + 'Katalog.json') && 'katalog/ fehlt'
test('Echter Katalog: Keine gestrichene Übung kommt in die Installation, kein fester Verweis im Code zeigt auf eine', { skip: ohneKatalog }, async (t) => {
  const roh = JSON.parse(readFileSync(echt + 'Katalog.json', 'utf8')), weg = roh.filter(e => e.ordnung.liste === 'Ausgeschlossen'), auswahl = new Set(roh.filter(e => e.ordnung.liste === 'Auswahl').map(e => e.id))
  assert.equal(weg.length, 165); assert.equal(auswahl.size, 1171)
  const u = await umgebung(); t.after(() => u.ende())
  await importieren(u.pool, echt); u.app.katalogBestand.ungueltig()
  const { rows: [n] } = await u.pool.query('SELECT count(*)::int AS n FROM katalog_uebung'); assert.equal(n.n, roh.length - weg.length)
  // Alles, was die App von den Übungen lädt (Übersicht und Blöcke), nennt keine: weder als Übung noch als Lernschritt noch in einem Text
  const cookie = await adminCookie(u.app), hole = async (pfad) => (await anfrage(u.app, 'GET', pfad, { cookie })).body, ix = JSON.parse(await hole('/api/v1/offline')), gestrichen = new Set(weg.map(e => e.id))
  const text = (await Promise.all([ix.katalog.uebersicht, ...ix.katalog.bloecke].map(hole))).join('\n') + await hole('/api/v1/katalog/uebungen?status=alle'), genannt = new Set(text.match(/UEB-\d{6}(?:-A\d+)?/g))
  assert.ok(genannt.size > 1100); assert.deepEqual([...genannt].filter(id => gestrichen.has(id)), [])
  const fest = [...C.FERTIGKEITEN.flatMap(f => [f.uebung, ...f.straenge.flatMap(s => s.schritte.flatMap(x => x.uebungen))]), ...Object.values(C.ZUSATZKARTEN).flatMap(k => k.ueb), ...Object.keys(UEBUNG_BOARD)]
  assert.ok(fest.length > 100); assert.deepEqual([...new Set(fest)].filter(id => !auswahl.has(id)), [])
})
