import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, mkdir, rm, utimes } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { umgebung, anfrage, anmelden, adminCookie } from './hilfe.js'
import { importieren } from '../server/katalog/import.js'
import { anforderungen, bewerten } from '../server/katalog/regeln.js'
import { coachMerkmale } from '../gemeinsam/coach/katalog.js'
import { einsatzFuerApp } from '../server/module/offline.js'

const eintrag = (id, name, umgebung, extra = {}) => ({
  id, name, level: 2, technik: 2, seite: 'Beidseitig gleichzeitig', start: 'Start ' + id, version: { aufgenommen: '1.0', geaendert: '1.0' },
  muskeln: { primaer: ['brust'], sekundaer: ['trizeps'], stabilisierend: [] },
  umgebung: { keller: 'Grundsätzlich möglich', garten: 'Grundsätzlich möglich', ort_moeglich: null, bank: null, ...umgebung },
  ordnung: { grund_id: 'GRU-001', grunduebung: 'Testgruppe', bereich: 'Drücken', variante: 'V', liste: 'Auswahl', reihenfolge: Number(id.slice(4)) },
  ...extra
})
function testkatalog() {
  return [
    eintrag('UEB-000001', 'Liegestütz', { geraet: 'none', ort_moeglich: ['drinnen', 'draußen'] }),
    eintrag('UEB-000002', 'Bankdrücken Kurzhantel', { geraet: 'kurzhanteln', keller: 'Aufbau prüfen', bank: { stufe: 0, neigung_grad: 0 } },
      { muskeln: { primaer: ['bizeps'], sekundaer: [], stabilisierend: [] } }),
    eintrag('UEB-000003', 'Latzug', { geraet: 'maxxus_81', keller: 'Aufbau prüfen', garten: 'Nicht vorgesehen', kraftstation: { station: 'Oberer Seilzug' }, bank: { stufe: 0 } },
      { muskeln: { primaer: ['latissimus'], sekundaer: ['bizeps'], stabilisierend: [] } }),
    eintrag('UEB-000004', 'Zwei Bänder', { geraet: 'none' }, { ordnung: { grund_id: 'GRU-001', liste: 'Zwei Bänder', reihenfolge: 4 } }),
    eintrag('UEB-000005', 'Fehlt im Keller', { geraet: 'kurzhanteln', keller: 'Gerät fehlt' }),
    eintrag('UEB-000006', 'Boxsprung', { geraet: 'box', keller: 'Gerät fehlt', garten: 'Nicht vorgesehen', ort_moeglich: ['drinnen'] })
  ]
}
async function schreiben(ordner, katalog, version = '1.0') {
  await mkdir(ordner, { recursive: true })
  await writeFile(join(ordner, 'Katalog.json'), JSON.stringify(katalog))
  await writeFile(join(ordner, 'Grunduebungen.json'), JSON.stringify({ version, stand: '2026-12-20', grunduebungen: [{ id: 'GRU-001', name: 'Testgruppe', bereich: 'Drücken', varianten: [] }], archiv: [] }))
  await writeFile(join(ordner, 'Begriffe.json'), JSON.stringify({
    muskel: { brust: 'Brust', trizeps: 'Trizeps', bizeps: 'Bizeps', latissimus: 'Latissimus' },
    geraet: { none: { name: 'Ohne Geräte' }, kurzhanteln: { name: 'Kurzhanteln' } }, nicht_auf_muskelkarte: ['hueftbeuger'], verlauf: ['akut']
  }))
}

test('Regeln: Anforderungen und Bewertung', () => {
  assert.deepEqual(anforderungen({ umgebung: { geraet: 'maxxus_81', kraftstation: { station: 'Curlpult der Bank', griff: 'Freie SZ-Hantel' }, bank: { stufe: 0, curlpult: true } } }),
    { alternativen: [['bank', 'bank_curlpult', 'sz_hantel']], bankZusatz: ['bank', 'bank_curlpult'] })
  assert.equal(anforderungen({ umgebung: { geraet: 'maxxus_81', kraftstation: { station: 'Unbekannt' } } }).alternativen, null, 'unbekannte Station → offen')
  assert.equal(anforderungen({ umgebung: { geraet: 'car' } }).alternativen, null)
  assert.deepEqual(anforderungen({ umgebung: { geraet: 'baender', band: { anker: 'Sprossenwand' } } }).alternativen, [['baender', 'sprossenwand'], ['baender', 'reck']])
  const zeile = { liste: 'Auswahl', keller: 'Aufbau prüfen', garten: 'Aufbau prüfen', ort_moeglich: null, alternativen: [['kurzhanteln']], bank_zusatz: ['bank'] }
  const f = new Map([['kurzhanteln', { bestand: true, gesperrt: false, gewaehlt: true }]])
  assert.equal(bewerten(zeile, { katalog_ort: 'keller', art: 'drinnen' }, f).status, 'nicht_verfuegbar', 'Bank fehlt im Keller')
  assert.deepEqual(bewerten(zeile, { katalog_ort: 'garten', art: 'draussen' }, f), { status: 'verfuegbar', aufbau: true }, 'im Garten gilt die Bankangabe nicht')
  // zwei Aufbauten: der günstigere gilt
  const zwei = { ...zeile, alternativen: [['baender', 'sprossenwand'], ['baender', 'reck']], bank_zusatz: [] }
  const g = new Map([['baender', { bestand: true, gewaehlt: true }], ['reck', { bestand: true, gewaehlt: true }]])
  assert.equal(bewerten(zwei, { katalog_ort: null, art: 'draussen' }, g).status, 'verfuegbar')
})

test('Katalog, Geräte, Auswahl, Anpassungen und Konflikte', async (t) => {
  const ordner = await mkdtemp(join(tmpdir(), 'ks-katalog-'))
  await schreiben(ordner, testkatalog())
  const modelle = await mkdtemp(join(tmpdir(), 'ks-modelle-'))
  await writeFile(join(modelle, 'index.html'), '<!doctype html><title>3D</title>')
  await writeFile(join(modelle, 'csp.json'), JSON.stringify({ stil: ['sha256-6nKOzzTP3oyAi3DqsHpz1mPAfM+s1S4jYMhtuCcGsoA=', "'unsafe-inline'", 'sha256-x; script-src *'] }))
  await writeFile(join(modelle, 'animationen.json'), JSON.stringify([{ id: 'latzug', katalog: 'UEB-000003', atmung: 'UEB-000003', bezug: 'genau' },
    { id: 'kh_test', katalog: 'GRU-001', atmung: 'UEB-000002', bezug: 'ausfuehrung' }, { id: 'kh_falsch', katalog: 'GRU-002', atmung: 'x', bezug: 'genau' }]))
  const u = await umgebung({ KS_MODELLE_ORDNER: modelle }, { katalog: ordner })
  t.after(() => u.ende())
  const { app, pool } = u
  const admin = await adminCookie(app)
  const neu = await anfrage(app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name: 'anna', anzeigename: 'Anna', passwort: 'Gruener-Baum-Pw-1' } })
  let anna = await anmelden(app, 'anna', 'Gruener-Baum-Pw-1')
  anna = (await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: anna, daten: { alt: 'Gruener-Baum-Pw-1', neu: 'Roter-Ballon-22' } })).cookie
  assert.ok(neu.json.benutzer.id)

  // Import: zweiter Lauf ohne Änderung tut nichts
  assert.equal((await importieren(pool, ordner)).unveraendert, true)
  const stand = await anfrage(app, 'GET', '/api/v1/katalog/stand', { cookie: anna })
  assert.equal(stand.json.version, '1.0')
  assert.equal(stand.json.anzahl, 6)

  // Rechte: Bestand und Katalog pflegen nur Admins
  for (const [m, p, d] of [['POST', '/api/v1/orte', { name: 'X' }], ['PUT', '/api/v1/katalog/anpassungen/UEB-000001', { ausgeblendet: true }], ['GET', '/api/v1/katalog/konflikte']]) {
    assert.equal((await anfrage(app, m, p, { cookie: anna, daten: d })).status, 403, `${m} ${p}`)
  }

  // ohne Ort: nur Übungen ohne Gerät
  let liste = await anfrage(app, 'GET', '/api/v1/katalog/uebungen', { cookie: anna })
  assert.deepEqual(liste.json.uebungen.map(x => x.id), ['UEB-000001'])

  // Bestand anlegen
  const keller = (await anfrage(app, 'POST', '/api/v1/orte', { cookie: admin, daten: { name: 'Keller', katalog_ort: 'keller' } })).json.id
  const wohnzimmer = (await anfrage(app, 'POST', '/api/v1/orte', { cookie: admin, daten: { name: 'Wohnzimmer', reihenfolge: 1 } })).json.id
  assert.equal((await anfrage(app, 'POST', '/api/v1/orte', { cookie: admin, daten: { name: 'keller' } })).status, 409)
  const kh = await anfrage(app, 'POST', '/api/v1/geraete', { cookie: admin, daten: { ort_id: keller, typ: 'kurzhanteln', name: 'Kurzhanteln 2–20 kg', link: 'https://example.org/kh' } })
  assert.equal(kh.status, 201)
  const station = (await anfrage(app, 'POST', '/api/v1/geraete', { cookie: admin, daten: { ort_id: keller, typ: 'maxxus_81', name: 'Kraftstation' } })).json.id
  await anfrage(app, 'POST', '/api/v1/geraete', { cookie: admin, daten: { ort_id: wohnzimmer, typ: 'sonstiges', name: 'Sprungbox', funktionen: ['sprungbox'] } })
  assert.equal((await anfrage(app, 'POST', '/api/v1/geraete', { cookie: admin, daten: { ort_id: keller, typ: 'sonstiges', name: 'X', funktionen: ['gibtsnicht'] } })).status, 400)
  assert.equal((await anfrage(app, 'POST', '/api/v1/geraete', { cookie: admin, daten: { ort_id: keller, typ: 'sonstiges', name: 'X', link: 'javascript:alert(1)' } })).status, 400)

  // neue Geräte sind zunächst nicht gewählt
  let bestand = (await anfrage(app, 'GET', '/api/v1/geraete', { cookie: anna })).json
  const fid = (ort, f) => bestand.orte.find(o => o.id === ort).geraete.flatMap(g => g.funktionen).find(x => x.funktion === f).id
  assert.ok(bestand.orte.every(o => o.geraete.every(g => g.funktionen.every(f => !f.gewaehlt))))
  liste = await anfrage(app, 'GET', '/api/v1/katalog/uebungen?status=alle', { cookie: anna })
  const st = (id) => liste.json.uebungen.find(x => x.id === id)?.status
  assert.equal(st('UEB-000001'), 'verfuegbar')
  assert.equal(st('UEB-000002'), 'nicht_gewaehlt')
  assert.equal(st('UEB-000004'), 'nicht_in_auswahl')
  assert.equal(st('UEB-000005'), 'nicht_verfuegbar')
  assert.equal(st('UEB-000006'), 'nicht_gewaehlt', 'Sprungbox im Wohnzimmer vorhanden, nicht gewählt')

  // Auswahl: Kurzhanteln ohne Bank reicht nicht für die Bankübung
  const waehlen = async (liste2) => anfrage(app, 'PUT', '/api/v1/ich/geraeteauswahl', { cookie: anna, daten: { auswahl: liste2 } })
  assert.equal((await waehlen([{ ausfuehrung_id: fid(keller, 'kurzhanteln'), gewaehlt: true }])).status, 200)
  liste = await anfrage(app, 'GET', '/api/v1/katalog/uebungen?status=alle', { cookie: anna })
  const b2 = liste.json.uebungen.find(x => x.id === 'UEB-000002')
  assert.equal(b2.status, 'nicht_gewaehlt')
  assert.deepEqual(b2.orte.find(o => o.ort_id === keller).fehlt, ['bank'])
  bestand = (await waehlen([{ ausfuehrung_id: fid(keller, 'bank'), gewaehlt: true }, { ausfuehrung_id: fid(keller, 'kabel_oben'), gewaehlt: true },
    { ausfuehrung_id: fid(wohnzimmer, 'sprungbox'), gewaehlt: true }])).json
  assert.equal((await waehlen([{ ausfuehrung_id: '00000000-0000-7000-8000-000000000000', gewaehlt: true }])).status, 404)
  const { rows: [abgl] } = await pool.query(`SELECT version, herkunft, aenderung_nr FROM geraeteauswahl WHERE ausfuehrung_id = $1`, [fid(keller, 'kurzhanteln')])
  assert.equal(abgl.herkunft, 'app'); assert.ok(Number(abgl.aenderung_nr) > 0)

  liste = await anfrage(app, 'GET', '/api/v1/katalog/uebungen', { cookie: anna })
  assert.deepEqual(liste.json.uebungen.map(x => x.id), ['UEB-000001', 'UEB-000002', 'UEB-000003', 'UEB-000006'])
  assert.equal(liste.json.uebungen.find(x => x.id === 'UEB-000002').aufbau, true, 'Aufbau prüfen aus dem Katalog')
  assert.deepEqual(liste.json.uebungen.find(x => x.id === 'UEB-000003').animation, { id: 'latzug', genau: true, atmung: 'UEB-000003', bezug: 'genau' })
  assert.deepEqual(liste.json.uebungen.find(x => x.id === 'UEB-000001').animation, { id: 'kh_test', genau: false, atmung: 'UEB-000002', bezug: 'ausfuehrung' }, 'Beispiel der Grundübung')
  assert.deepEqual(liste.json.uebungen.find(x => x.id === 'UEB-000002').animation, { id: 'kh_test', genau: true, atmung: 'UEB-000002', bezug: 'ausfuehrung' }, 'gezeigte Ausführung')
  // Filter: Ort und Muskel
  assert.deepEqual((await anfrage(app, 'GET', `/api/v1/katalog/uebungen?ort=${wohnzimmer}`, { cookie: anna })).json.uebungen.map(x => x.id), ['UEB-000001', 'UEB-000006'])
  assert.deepEqual((await anfrage(app, 'GET', '/api/v1/katalog/uebungen?muskel=bizeps', { cookie: anna })).json.uebungen.map(x => x.id), ['UEB-000002', 'UEB-000003'])
  assert.deepEqual((await anfrage(app, 'GET', '/api/v1/katalog/uebungen?muskel=bizeps&rolle=primaer', { cookie: anna })).json.uebungen.map(x => x.id), ['UEB-000002'])
  assert.deepEqual((await anfrage(app, 'GET', '/api/v1/katalog/uebungen?q=latz', { cookie: anna })).json.uebungen.map(x => x.id), ['UEB-000003'])
  assert.equal((await anfrage(app, 'GET', '/api/v1/katalog/uebungen?muskel=DROP%20TABLE', { cookie: anna })).status, 400)

  // gemeinsame Sperre: gilt für alle, den Grund sehen nur Admins
  await anfrage(app, 'PATCH', `/api/v1/geraete/${station}`, { cookie: admin, daten: { gesperrt: true, sperrgrund: 'Seil gerissen' } })
  liste = await anfrage(app, 'GET', '/api/v1/katalog/uebungen?status=alle', { cookie: anna })
  assert.equal(liste.json.uebungen.find(x => x.id === 'UEB-000003').status, 'nicht_verfuegbar')
  const sichtAnna = (await anfrage(app, 'GET', '/api/v1/geraete', { cookie: anna })).json.orte[0].geraete.find(g => g.id === station)
  assert.equal(sichtAnna.gesperrt, true); assert.equal(sichtAnna.sperrgrund, null)
  assert.equal((await anfrage(app, 'GET', '/api/v1/geraete', { cookie: admin })).json.orte[0].geraete.find(g => g.id === station).sperrgrund, 'Seil gerissen')
  await anfrage(app, 'PATCH', `/api/v1/geraete/${station}`, { cookie: admin, daten: { gesperrt: false } })
  // Funktionen eines Geräts ändern: abgewählte Funktion verschwindet samt persönlicher Auswahl
  await anfrage(app, 'PATCH', `/api/v1/geraete/${station}`, { cookie: admin, daten: { funktionen: ['kabel_oben', 'kabel_unten'] } })
  liste = await anfrage(app, 'GET', '/api/v1/katalog/uebungen?status=alle', { cookie: anna })
  assert.equal(liste.json.uebungen.find(x => x.id === 'UEB-000003').status, 'nicht_verfuegbar', 'Bank an der Station entfernt')
  await anfrage(app, 'PATCH', `/api/v1/geraete/${station}`, { cookie: admin, daten: { funktionen: ['kabel_oben', 'kabel_unten', 'bank'] } })
  bestand = (await anfrage(app, 'GET', '/api/v1/geraete', { cookie: anna })).json
  await waehlen([{ ausfuehrung_id: fid(keller, 'bank'), gewaehlt: true }])

  // Einzelansicht
  const d = await anfrage(app, 'GET', '/api/v1/katalog/uebungen/UEB-000002', { cookie: anna })
  assert.equal(d.status, 200); assert.equal(d.json.uebung.start, 'Start UEB-000002'); assert.equal(d.json.mitgeliefert, null)
  assert.equal((await anfrage(app, 'GET', '/api/v1/katalog/uebungen/UEB-999999', { cookie: anna })).status, 404)

  // Anpassungen: Name ändern, Übung ausblenden
  assert.equal((await anfrage(app, 'PUT', '/api/v1/katalog/anpassungen/UEB-000001', { cookie: admin, daten: { daten: { name: 'Liegestütz (Haus)', level: 3 } } })).status, 200)
  assert.equal((await anfrage(app, 'PUT', '/api/v1/katalog/anpassungen/UEB-000001', { cookie: admin, daten: { daten: { muskeln: {} } } })).status, 400, 'nur anpassbare Felder')
  await anfrage(app, 'PUT', '/api/v1/katalog/anpassungen/UEB-000002', { cookie: admin, daten: { ausgeblendet: true } })
  liste = await anfrage(app, 'GET', '/api/v1/katalog/uebungen', { cookie: anna })
  assert.deepEqual(liste.json.uebungen.map(x => x.id), ['UEB-000001', 'UEB-000003', 'UEB-000006'])
  assert.equal(liste.json.uebungen[0].name, 'Liegestütz (Haus)')
  assert.equal(liste.json.uebungen[0].level, 3)
  assert.equal((await anfrage(app, 'GET', '/api/v1/katalog/uebungen/UEB-000002', { cookie: anna })).status, 404, 'ausgeblendet für Benutzer')
  const adm2 = await anfrage(app, 'GET', '/api/v1/katalog/uebungen/UEB-000001', { cookie: admin })
  assert.equal(adm2.json.mitgeliefert.name, 'Liegestütz'); assert.equal(adm2.json.uebung.name, 'Liegestütz (Haus)')
  assert.equal((await anfrage(app, 'GET', '/api/v1/katalog/uebungen?ausgeblendete=true&status=alle', { cookie: admin })).json.uebungen.some(x => x.id === 'UEB-000002' && x.ausgeblendet), true)

  // Update des Katalogs: UEB-000001 (angepasst) und UEB-000002 (nur ausgeblendet) geändert, UEB-000006 entfällt, UEB-000007 neu
  const k2 = testkatalog().filter(e => e.id !== 'UEB-000006')
  k2[0].start = 'Neuer Start'; k2[0].name = 'Liegestütz neu'; k2[1].start = 'Neuer Start 2'
  k2.push(eintrag('UEB-000007', 'Neu dabei', { geraet: 'none' }))
  await schreiben(ordner, k2, '1.1')
  const r = await importieren(pool, ordner)
  assert.deepEqual({ neu: r.neu, geaendert: r.geaendert, entfallen: r.entfallen, konflikte: r.konflikte }, { neu: 1, geaendert: 2, entfallen: 1, konflikte: 1 })
  liste = await anfrage(app, 'GET', '/api/v1/katalog/uebungen', { cookie: anna })
  assert.deepEqual(liste.json.uebungen.map(x => x.id), ['UEB-000001', 'UEB-000003', 'UEB-000007'], 'Ausblendung bleibt, entfallene fehlt')
  const konflikte = (await anfrage(app, 'GET', '/api/v1/katalog/konflikte', { cookie: admin })).json
  assert.equal(konflikte.length, 1)
  assert.equal(konflikte[0].uebung_id, 'UEB-000001')
  assert.equal(konflikte[0].alt.name, 'Liegestütz'); assert.equal(konflikte[0].neu.name, 'Liegestütz neu'); assert.equal(konflikte[0].neu.start, 'Neuer Start'); assert.equal(konflikte[0].anpassung.name, 'Liegestütz (Haus)')
  assert.equal((await anfrage(app, 'PUT', '/api/v1/katalog/anpassungen/UEB-000001', { cookie: admin, daten: { daten: { name: 'X' } } })).json.fehler, 'katalog.konflikt_offen')
  // erneuter Import mit weiterer Änderung legt keinen zweiten offenen Konflikt an
  k2[0].start = 'Noch neuer'
  await schreiben(ordner, k2, '1.2')
  assert.equal((await importieren(pool, ordner)).konflikte, 1)
  assert.equal((await anfrage(app, 'GET', '/api/v1/katalog/konflikte', { cookie: admin })).json.length, 1)
  // Wahl „neu“: Anpassung weg, mitgelieferter Name zurück
  assert.equal((await anfrage(app, 'POST', `/api/v1/katalog/konflikte/${konflikte[0].id}`, { cookie: admin, daten: { wahl: 'neu' } })).status, 200)
  assert.equal((await anfrage(app, 'POST', `/api/v1/katalog/konflikte/${konflikte[0].id}`, { cookie: admin, daten: { wahl: 'neu' } })).status, 404)
  liste = await anfrage(app, 'GET', '/api/v1/katalog/uebungen', { cookie: anna })
  assert.equal(liste.json.uebungen[0].name, 'Liegestütz neu')
  assert.equal((await anfrage(app, 'GET', '/api/v1/katalog/uebungen/UEB-000001', { cookie: anna })).json.uebung.start, 'Noch neuer')
  // Wahl „anpassung“: Anpassung bleibt auf dem neuen Stand
  await anfrage(app, 'PUT', '/api/v1/katalog/anpassungen/UEB-000003', { cookie: admin, daten: { daten: { name: 'Latzug MOST GRIP' } } })
  k2[2].start = 'Latzug neu'; k2[2].name = 'Latzug sitzend neu'
  await schreiben(ordner, k2, '1.3')
  await importieren(pool, ordner)
  const k3 = (await anfrage(app, 'GET', '/api/v1/katalog/konflikte', { cookie: admin })).json
  await anfrage(app, 'POST', `/api/v1/katalog/konflikte/${k3[0].id}`, { cookie: admin, daten: { wahl: 'anpassung' } })
  const lz = (await anfrage(app, 'GET', '/api/v1/katalog/uebungen/UEB-000003', { cookie: anna })).json.uebung
  assert.equal(lz.name, 'Latzug MOST GRIP'); assert.equal(lz.start, 'Latzug neu')
  await importieren(pool, ordner)
  assert.equal((await anfrage(app, 'GET', '/api/v1/katalog/konflikte', { cookie: admin })).json.length, 0)

  // Update ändert nur Felder, die die Anpassung nicht belegt: kein Konflikt, Anpassung geht still mit
  k2[2].umgebung.platz = 'Mehr Platz'
  await schreiben(ordner, k2, '1.4')
  assert.equal((await importieren(pool, ordner)).konflikte, 0)
  assert.equal((await anfrage(app, 'GET', '/api/v1/katalog/uebungen/UEB-000003', { cookie: anna })).json.uebung.name, 'Latzug MOST GRIP')
  // Update ändert ein angepasstes Feld → Konflikt; das nächste Update kehrt zur Grundlage zurück → Konflikt schließt sich
  const name03 = k2[2].name
  k2[2].name = 'Latzug umbenannt'
  await schreiben(ordner, k2, '1.5')
  assert.equal((await importieren(pool, ordner)).konflikte, 1)
  k2[2].name = name03
  await schreiben(ordner, k2, '1.6')
  assert.equal((await importieren(pool, ordner)).konflikte, 0)
  assert.equal((await anfrage(app, 'GET', '/api/v1/katalog/konflikte', { cookie: admin })).json.length, 0, 'Rückkehr zur Grundlage schließt den Konflikt')
  assert.equal((await anfrage(app, 'PUT', '/api/v1/katalog/anpassungen/UEB-000003', { cookie: admin, daten: { daten: { name: 'Latzug MOST GRIP', dos: ['Ruhig'] } } })).status, 200)

  // Übersicht im Speicher eines zweiten Containers (eigener Bestand auf derselben Datenbank) sieht Änderungen sofort
  const { Bestand } = await import('../server/katalog/bestand.js')
  const zweiter = new Bestand(pool)
  assert.equal((await zweiter.liste()).find(x => x.id === 'UEB-000001').ausgeblendet, false)
  await anfrage(app, 'PUT', '/api/v1/katalog/anpassungen/UEB-000001', { cookie: admin, daten: { ausgeblendet: true } })
  assert.equal((await zweiter.liste()).find(x => x.id === 'UEB-000001').ausgeblendet, true)
  await anfrage(app, 'DELETE', '/api/v1/katalog/anpassungen/UEB-000001', { cookie: admin })

  // Namen nur aus Leerzeichen: 400 statt Datenbankfehler
  assert.equal((await anfrage(app, 'POST', '/api/v1/orte', { cookie: admin, daten: { name: '   ' } })).status, 400)
  assert.equal((await anfrage(app, 'PATCH', `/api/v1/geraete/${station}`, { cookie: admin, daten: { name: '  ' } })).status, 400)

  // 3D-Ansicht: eigene CSP mit WebAssembly, Einbettung nur von derselben Adresse; App selbst ohne
  const d3 = await anfrage(app, 'GET', '/3d/index.html')
  assert.equal(d3.status, 200)
  assert.match(d3.headers['content-security-policy'], /script-src 'self' 'wasm-unsafe-eval'/)
  assert.match(d3.headers['content-security-policy'], /frame-ancestors 'self'/)
  assert.match(d3.headers['content-security-policy'], /style-src 'self' 'sha256-6nKOzzTP3oyAi3DqsHpz1mPAfM\+s1S4jYMhtuCcGsoA='; /, 'nur gültige Prüfsummen aus csp.json')
  assert.doesNotMatch(d3.headers['content-security-policy'], /unsafe-inline|script-src \*/)
  // /3d/ (Startseite des Service Workers der Ansicht) liefert auch mit gzip die 3D-Seite, nicht die der App
  const wurzel = await anfrage(app, 'GET', '/3d/', { kopf: { 'accept-encoding': 'gzip, deflate, br' } })
  assert.equal(wurzel.status, 200)
  assert.equal(wurzel.body, '<!doctype html><title>3D</title>')
  assert.match(wurzel.headers['content-security-policy'], /wasm-unsafe-eval/)
  // Update des Modell-Pakets: index.html mit gleicher Größe und gleichem Datum (so packt modelle-paket.mjs) kommt trotzdem neu an
  const datum = new Date('2026-01-01T00:00:00Z')
  await utimes(join(modelle, 'index.html'), datum, datum)
  const vorher = await anfrage(app, 'GET', '/3d/index.html')
  await writeFile(join(modelle, 'index.html'), '<!doctype html><title>3E</title>')
  await utimes(join(modelle, 'index.html'), datum, datum)
  const altEtag = `W/"${Buffer.byteLength(vorher.body).toString(16)}-${datum.getTime().toString(16)}"`
  for (const kopf of [{ 'if-none-match': altEtag, 'if-modified-since': datum.toUTCString() }, { 'if-modified-since': datum.toUTCString() }]) {
    const nachher = await anfrage(app, 'GET', '/3d/index.html', { kopf })
    assert.equal(nachher.status, 200, 'nie „unverändert“ für die Seite der 3D-Ansicht')
    assert.equal(nachher.body, '<!doctype html><title>3E</title>')
    assert.equal(nachher.headers.etag ?? nachher.headers['last-modified'], undefined)
  }
  // Dateien mit Prüfsumme im Namen ändern sich nie, auch mit mehrteiliger Endung (…form.bin); alles andere fragt jedes Mal nach
  for (const [name, fest] of [['a.0123456789ab.js', true], ['a.0123456789ab.form.bin', true], ['a.0123456789ab.bew.bin', true], ['a.form.bin', false], ['a.0123456789a.bin', false]]) {
    await writeFile(join(modelle, name), 'x'.repeat(200))
    await writeFile(join(modelle, name + '.gz'), gzipSync('x'.repeat(200)))
    for (const annehmen of ['gzip, deflate, br', 'identity']) {
      const r = await anfrage(app, 'GET', '/3d/' + name, { kopf: { 'accept-encoding': annehmen } })
      assert.equal(r.status, 200)
      assert.equal(r.headers['content-encoding'], annehmen === 'identity' ? undefined : 'gzip', name)
      assert.equal(r.headers['cache-control'], fest ? 'public, max-age=31536000, immutable' : 'no-cache', name + ' ' + annehmen)
    }
  }
  const reise = await anfrage(app, 'GET', '/3d/..%2f..%2f..%2fetc%2fpasswd')
  assert.ok(!/root:/.test(reise.body), 'kein Pfad aus der Anfrage')
  const api = await anfrage(app, 'GET', '/api/v1/gesundheit')
  assert.doesNotMatch(api.headers['content-security-policy'], /wasm-unsafe-eval/)
  assert.match(api.headers['content-security-policy'], /frame-ancestors 'none'/)

  const { rows: prot } = await pool.query(`SELECT aktion FROM protokoll WHERE aktion LIKE 'katalog.%' OR aktion LIKE 'geraet.%' OR aktion LIKE 'ort.%'`)
  assert.ok(prot.some(p => p.aktion === 'katalog.konflikt') && prot.some(p => p.aktion === 'geraet.gesperrt') && prot.some(p => p.aktion === 'ort.angelegt'))
})

const echt = fileURLToPath(new URL('../katalog/', import.meta.url))
test('Import des echten Katalogs', { skip: !existsSync(echt + 'Katalog.json') && 'katalog/ fehlt (arbeitskopie.sh legt ihn an)' }, async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const start = Date.now()
  const r = await importieren(u.pool, echt)
  const dauer = Date.now() - start
  assert.equal(r.unveraendert, false)
  assert.ok(r.neu > 1100, `${r.neu} Ausführungen`)
  assert.equal((await importieren(u.pool, echt)).unveraendert, true)
  const { rows: [z] } = await u.pool.query(`SELECT count(*)::int AS n, count(*) FILTER (WHERE daten->'ordnung'->>'liste' = 'Auswahl')::int AS auswahl FROM katalog_uebung`)
  assert.equal(z.n, r.neu)
  const zeilen = await u.app.katalogBestand.liste()
  const offen = zeilen.filter(x => x.liste === 'Auswahl' && !x.alternativen)
  assert.deepEqual(offen.map(x => x.id), [], 'jede Ausführung der Auswahl hat eine Gerätezuordnung')
  // Schritt 3e: die Übersicht im Speicher trägt die geprüften Felder (gleiche Merkmale wie aus der ganzen Ausführung)
  const auswahl = zeilen.filter(x => x.liste === 'Auswahl')
  assert.equal(auswahl.filter(x => x.coach.geprueft && x.coach.dosierung).length, 1113)
  assert.equal(auswahl.filter(x => x.coach.pruefung === 'NICHT_FREIGEGEBEN').length, 58)
  const { rows: [voll] } = await u.pool.query(`SELECT daten FROM katalog_uebung WHERE id = 'UEB-001060'`)
  assert.deepEqual(zeilen.find(x => x.id === 'UEB-001060').coach, { ...coachMerkmale(voll.daten), leichter: zeilen.find(x => x.id === 'UEB-001060').coach.leichter })
  assert.equal(Object.keys(u.app.katalogBestand.auflagen).length, 8, 'Texte der sieben Auflagen aus dem Katalog und der Fixpunkt')
  // Jede Ausführung trägt auf dem Server dieselben Merkmale wie aus der ganzen Datei (auch, was an der Kraftstation hängt).
  const { rows: alle } = await u.pool.query('SELECT id, daten FROM katalog_uebung')
  const coachVon = new Map(zeilen.map(x => [x.id, x.coach]))
  assert.deepEqual(alle.filter(x => { try { assert.deepEqual(coachVon.get(x.id), { ...coachMerkmale(x.daten), leichter: coachVon.get(x.id).leichter }) } catch { return true } return false }).map(x => x.id), [])
  assert.equal(auswahl.filter(x => x.coach.auflagen.includes('A-FIXPUNKT')).length, 17, 'geführte Stange als Fixpunkt')
  const admin = await adminCookie(u.app)
  const b = (await anfrage(u.app, 'GET', '/api/v1/katalog/begriffe', { cookie: admin })).json
  assert.equal(Object.keys(b.beschwerden).length, 11); assert.equal(b.beschwerden['B-A'].region.length > 0, true)
  assert.equal(b.auflagen['A-HILFE'].length > 20, true); assert.ok(b.belege['FP-ACSM-2011'].url.startsWith('https://'))
  const d = (await anfrage(u.app, 'GET', '/api/v1/katalog/uebungen/UEB-001060', { cookie: admin })).json
  assert.equal(d.uebung.sicherheit.einsatz.ergebnis, 'GEPRUEFT_MIT_AUFLAGE')
  assert.deepEqual(Object.keys(einsatzFuerApp(voll.daten.sicherheit.einsatz)).length, 15)
  t.diagnostic(`Katalog ${r.version}: ${r.neu} Ausführungen (${z.auswahl} in der Auswahl) in ${dauer} ms importiert`)
})

test('Start mit schon übernommenem Katalog: Die Prüfsumme genügt; andere, kaputte und fehlende Dateien fallen weiter auf', async (t) => {
  const ordner = await mkdtemp(join(tmpdir(), 'ks-katalog-'))
  await schreiben(ordner, testkatalog())
  const u = await umgebung({}, { katalog: ordner })
  t.after(() => u.ende())
  assert.deepEqual(await importieren(u.pool, ordner), { version: '1.0', unveraendert: true, neu: 0, geaendert: 0, entfallen: 0, konflikte: 0 })
  await schreiben(ordner, testkatalog(), '1.1')
  assert.deepEqual(await importieren(u.pool, ordner), { version: '1.1', unveraendert: false, neu: 0, geaendert: 0, entfallen: 0, konflikte: 0 })
  assert.equal((await importieren(u.pool, ordner)).version, '1.1')
  await writeFile(join(ordner, 'Katalog.json'), '[{')
  await assert.rejects(importieren(u.pool, ordner), /Katalog\.json ist kein gültiges JSON/)
  await rm(join(ordner, 'Begriffe.json'))
  await assert.rejects(importieren(u.pool, ordner), /Begriffe\.json fehlt/)
})
