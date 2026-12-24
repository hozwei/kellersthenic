// Paket A (Einheiten) im Abgleich: Fassung der Vorlage, Ziel, Zuordnung „heute“, Aufbau am Board im Soll, Ausblenden einer
// Familie, Gewinner bei gleicher Gerätezeit (L11) und dieselbe Satzkennung auf zwei Geräten (L8, L16). Migration 0011.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { umgebung, anfrage, anmelden, adminCookie } from './hilfe.js'
import { satzId } from '../gemeinsam/einheiten.js'

const uuid = () => crypto.randomUUID()
const eintrag = (id, name) => ({
  id, name, level: 2, technik: 2, seite: 'Beidseitig', start: 'Start', version: { aufgenommen: '1.0', geaendert: '1.0' },
  muskeln: { primaer: ['brust'], sekundaer: [], stabilisierend: [] },
  umgebung: { geraet: 'none', keller: 'Grundsätzlich möglich', garten: 'Grundsätzlich möglich', ort_moeglich: ['drinnen', 'draußen'], bank: null },
  phasen: [{ nr: 1, phase: 'Ab', bewegung: 'runter', tempo: '2 s', atmung: 'Atme ein' }],
  ordnung: { grund_id: 'GRU-001', grunduebung: 'Testgruppe', bereich: 'Drücken', variante: 'V', liste: 'Auswahl', reihenfolge: Number(id.slice(4)) }
})
async function katalog() {
  const o = await mkdtemp(join(tmpdir(), 'ks-a-kat-'))
  await writeFile(join(o, 'Katalog.json'), JSON.stringify([eintrag('UEB-000001', 'Übung 1'), eintrag('UEB-000002', 'Übung 2')]))
  await writeFile(join(o, 'Grunduebungen.json'), JSON.stringify({ version: '1.0', stand: '2026-12-20', grunduebungen: [{ id: 'GRU-001', name: 'Testgruppe', bereich: 'Drücken', varianten: [] }], archiv: [] }))
  await writeFile(join(o, 'Begriffe.json'), JSON.stringify({ muskel: { brust: 'Brust' }, geraet: { none: { name: 'Ohne Geräte' } } }))
  return o
}

test('Paket A im Abgleich', async (t) => {
  const u = await umgebung({}, { katalog: await katalog() })
  t.after(() => u.ende())
  const { app } = u
  const admin = await adminCookie(app)
  const r0 = await anfrage(app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name: 'clara', anzeigename: 'Clara' } })
  const c0 = await anmelden(app, 'clara', r0.json.passwort)
  const w = await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: c0, daten: { alt: r0.json.passwort, neu: 'Training-Passwort-9' } })
  const cookie = w.cookie
  const ab = (aenderungen, seit = 0) => anfrage(app, 'POST', '/api/v1/abgleich', { cookie, daten: { seit, aenderungen } })
  const zeit = (s) => new Date(Date.UTC(2026, 11, 21, 10, 0, s)).toISOString()

  const vid = uuid(), zid = uuid()
  const block = (n) => ({ art: 'uebung', uebung_quelle: 'katalog', uebung_id: 'UEB-000001', name: 'Übung 1', soll: { saetze: 2, wiederholungen: n } })
  const vorlage = (n, mehr = {}) => ({ name: 'Runde', art: 'einheit', ort_id: null, entwurf: false, notiz: null, bloecke: [block(n)], ...mehr })

  await t.test('Fassung: neu 1, steigt mit geänderten Blöcken, sonst nicht; älterer App-Stand ohne Feld; nie rückwärts', async () => {
    let r = await ab([{ tabelle: 'vorlage', id: vid, daten: vorlage(8), geaendert_geraet: zeit(1) }])
    assert.equal(r.json.ergebnisse[0].zeile.daten.fassung, 1, r.body)
    // App zählt selbst hoch
    r = await ab([{ tabelle: 'vorlage', id: vid, version_basis: 1, daten: vorlage(9, { fassung: 2 }), geaendert_geraet: zeit(2) }])
    assert.equal(r.json.ergebnisse[0].zeile.daten.fassung, 2)
    // Name ändern: Fassung bleibt
    r = await ab([{ tabelle: 'vorlage', id: vid, version_basis: 2, daten: vorlage(9, { name: 'Runde neu', fassung: 2 }), geaendert_geraet: zeit(3) }])
    assert.equal(r.json.ergebnisse[0].zeile.daten.fassung, 2)
    // Älterer App-Stand ohne fassung und ziel_id ändert die Blöcke: der Server zählt
    r = await ab([{ tabelle: 'vorlage', id: vid, version_basis: 3, daten: vorlage(10), geaendert_geraet: zeit(4) }])
    assert.equal(r.json.ergebnisse[0].zeile.daten.fassung, 3)
    // Ein Gerät mit altem Stand schickt eine kleinere Fassung: nie rückwärts
    r = await ab([{ tabelle: 'vorlage', id: vid, version_basis: 4, daten: vorlage(11, { fassung: 1 }), geaendert_geraet: zeit(5) }])
    assert.equal(r.json.ergebnisse[0].zeile.daten.fassung, 4)
    assert.equal((await ab([{ tabelle: 'vorlage', id: uuid(), daten: vorlage(8, { fassung: 0 }) }])).json.ergebnisse[0].fehler, 'abgleich.schema')
  })

  await t.test('Ziel der Vorlage: eigenes Ziel, fehlendes wird leer, fremdes abgelehnt', async () => {
    await ab([{ tabelle: 'ziel', id: zid, daten: { art: 'kraft', text: null, beobachtung: null, fokus: [], rang: 1, aktiv: true, abschluss: null } }])
    let r = await ab([{ tabelle: 'vorlage', id: uuid(), daten: vorlage(8, { ziel_id: zid }) }])
    assert.equal(r.json.ergebnisse[0].zeile.daten.ziel_id, zid, r.body)
    r = await ab([{ tabelle: 'vorlage', id: uuid(), daten: vorlage(8, { ziel_id: uuid() }) }])
    assert.equal(r.json.ergebnisse[0].zeile.daten.ziel_id, null, 'weicher Bezug')
    // Review A R2: Vorlage und neues Ziel im selben Abgleich, die Vorlage steht zuerst in der Liste: der Bezug bleibt (ziel vor vorlage)
    const z2 = uuid(), v2 = uuid()
    r = await ab([{ tabelle: 'vorlage', id: v2, daten: vorlage(8, { ziel_id: z2 }) },
      { tabelle: 'ziel', id: z2, daten: { art: 'kraft', text: null, beobachtung: null, fokus: [], rang: 2, aktiv: true, abschluss: null } }])
    assert.deepEqual(r.json.ergebnisse.map(e => e.status), ['ok', 'ok'], r.body)
    assert.equal(r.json.ergebnisse.find(e => e.id === v2).zeile.daten.ziel_id, z2, r.body)
  })

  const eid = uuid(), euid = uuid()
  await t.test('Einheit-Übung mit „heute“ und Aufbau am Board; Grenzen im Schema', async () => {
    const einheit = { quelle: 'vorlage', vorlage_id: vid, vorlage_version: 4, name: 'Runde', ort_id: null, begonnen_am: zeit(10), beendet_am: null, regelversion: null, katalogstand: null, notiz: null }
    const soll = { saetze: 1, dauer_s: 7, intervall: { haenge: 6, entlastung_s: 3 }, board_seite: 4, griff: 'lb_m_27', neigung_grad: 0 }
    const eu = { einheit_id: eid, reihenfolge: 0, uebung_quelle: 'katalog', uebung_id: 'UEB-000001', uebung_version: null, name: 'Übung 1', soll, notiz: null,
      heute: { block: 0, verworfen: ['UEB-000002'] } }
    let r = await ab([{ tabelle: 'einheit', id: eid, daten: einheit }, { tabelle: 'einheit_uebung', id: euid, daten: eu }])
    assert.deepEqual(r.json.ergebnisse.map(e => e.status), ['ok', 'ok'], r.body)
    assert.deepEqual(r.json.ergebnisse[1].zeile.daten.heute, { block: 0, verworfen: ['UEB-000002'] })
    assert.deepEqual(r.json.ergebnisse[1].zeile.daten.soll, soll)
    // Älterer App-Stand ohne heute: bleibt erhalten
    const { heute, ...ohne } = eu
    r = await ab([{ tabelle: 'einheit_uebung', id: euid, version_basis: 1, daten: { ...ohne, reihenfolge: 1 } }])
    assert.deepEqual(r.json.ergebnisse[0].zeile.daten.heute, heute)
    for (const falsch of [{ ...eu, heute: { block: 60 } }, { ...eu, heute: { unbekannt: 1 } }, { ...eu, soll: { ...soll, board_seite: 5 } }, { ...eu, soll: { ...soll, griff: 'Leiste!' } },
      { ...eu, soll: { ...soll, neigung_grad: 91 } }, { ...eu, heute: null }]) {
      assert.equal((await ab([{ tabelle: 'einheit_uebung', id: uuid(), daten: falsch }])).json.ergebnisse[0].fehler, 'abgleich.schema', JSON.stringify(falsch))
    }
    // Zielübung: eine Katalogkennung oder keine; ohne das Feld (ältere App) bleibt sie stehen
    const zu = uuid(), zd = { art: 'kraft', text: null, beobachtung: null, fokus: [], rang: 1, aktiv: true, abschluss: null, ausgangswert: null, erfolge: [], vorbereitung_ab: null }
    r = await ab([{ tabelle: 'ziel', id: zu, daten: { ...zd, uebung_id: 'UEB-000043' } }])
    assert.equal(r.json.ergebnisse[0].zeile.daten.uebung_id, 'UEB-000043', r.body)
    r = await ab([{ tabelle: 'ziel', id: zu, version_basis: r.json.ergebnisse[0].zeile.version, daten: { ...zd, text: 'Ein Klimmzug' } }])
    assert.deepEqual([r.json.ergebnisse[0].zeile.daten.uebung_id, r.json.ergebnisse[0].zeile.daten.text], ['UEB-000043', 'Ein Klimmzug'], r.body)
    r = await ab([{ tabelle: 'ziel', id: uuid(), daten: { ...zd, uebung_id: 'x' } }])
    assert.equal(r.json.ergebnisse[0].status, 'abgelehnt', r.body)
    // Frei angelegte Übung ohne heute (Coach, ältere App): Standard {}
    r = await ab([{ tabelle: 'einheit_uebung', id: uuid(), daten: { ...ohne, reihenfolge: 2 } }])
    assert.deepEqual(r.json.ergebnisse[0].zeile.daten.heute, {})
  })

  await t.test('Ausblenden einer Familie (ausblenden:GRU-…)', async () => {
    const r = await ab([{ tabelle: 'coach_zustand', id: uuid(), daten: { schluessel: 'ausblenden:GRU-001', daten: { aus: true } } },
      { tabelle: 'coach_zustand', id: uuid(), daten: { schluessel: 'ausblenden:GRU-01', daten: { aus: true } } }])
    assert.deepEqual(r.json.ergebnisse.map(e => e.status), ['ok', 'abgelehnt'], r.body)
  })

  await t.test('Gewinner bei gleicher Millisekunde: der Server (L11), angegeben im Ergebnis', async () => {
    const id = uuid()
    const m = (wert) => ({ art: 'gewicht', wert, einheit: 'kg', gemessen_am: zeit(20), notiz: null })
    await ab([{ tabelle: 'messwert', id, daten: m(70), geaendert_geraet: zeit(20) }])
    await ab([{ tabelle: 'messwert', id, version_basis: 1, daten: m(71), geaendert_geraet: zeit(30) }])
    // Ein zweites Gerät kennt nur Version 1 und hat dieselbe Gerätezeit (gleiche Millisekunde) wie der Stand des Servers.
    let r = await ab([{ tabelle: 'messwert', id, version_basis: 1, daten: m(72), geaendert_geraet: zeit(30) }])
    assert.equal(r.json.ergebnisse[0].status, 'konflikt')
    assert.equal(r.json.ergebnisse[0].gewinner, 'server')
    assert.equal(r.json.ergebnisse[0].zeile.daten.wert, 71)
    assert.equal(r.json.ergebnisse[0].zeile.geaendert_geraet, zeit(30), 'dieselbe Gerätezeit: ohne gewinner hielte die App sich für den Gewinner')
    r = await ab([{ tabelle: 'messwert', id, version_basis: 1, daten: m(73), geaendert_geraet: zeit(31) }])
    assert.deepEqual([r.json.ergebnisse[0].status, r.json.ergebnisse[0].gewinner, r.json.ergebnisse[0].zeile.daten.wert], ['konflikt', 'geraet', 73])
    r = await ab([{ tabelle: 'messwert', id, version_basis: r.json.ergebnisse[0].zeile.version, daten: m(74), geaendert_geraet: zeit(32) }])
    assert.equal(r.json.ergebnisse[0].gewinner, undefined, 'ohne Konflikt kein Gewinner')
  })

  await t.test('Derselbe Satz auf zwei Geräten bestätigt: eine Zeile (feste Kennung), die andere Fassung als Konflikt', async () => {
    const sid = await satzId(euid, 1, null)
    const s = (wdh, sek) => ({ einheit_uebung_id: euid, nr: 1, seite: null, wiederholungen: wdh, last_kg: null, dauer_s: 7, strecke_m: null, erledigt_am: zeit(sek) })
    const a = await ab([{ tabelle: 'satz', id: sid, daten: s(6, 40), geaendert_geraet: zeit(40) }])
    const b = await ab([{ tabelle: 'satz', id: sid, daten: s(5, 41), geaendert_geraet: zeit(41) }])
    assert.equal(a.json.ergebnisse[0].status, 'ok')
    assert.deepEqual([b.json.ergebnisse[0].status, b.json.ergebnisse[0].gewinner], ['konflikt', 'geraet'])
    const { rows } = await u.pool.query('SELECT count(*)::int AS n FROM satz WHERE einheit_uebung_id = $1 AND geloescht_am IS NULL', [euid])
    assert.equal(rows[0].n, 1)
    // Gleicher Inhalt auf beiden Geräten (gleiche Zeit): kein Konflikt
    const c = await ab([{ tabelle: 'satz', id: sid, daten: s(5, 41), geaendert_geraet: zeit(41) }])
    assert.equal(c.json.ergebnisse[0].status, 'ok')
  })
})

test('Zusammengesetzte Sprachschlüssel der eigenen Einheiten: Gründe, Widersprüche, Griffe', () => {
  const wurzel = fileURLToPath(new URL('../', import.meta.url))
  const d = JSON.parse(readFileSync(join(wurzel, 'web/sprachen/de.json'), 'utf8'))
  // dynamische Schlüssel: alle Gründe der Prüfung, Widersprüche, Griffe
  for (const g of ['geraet', 'ausgeblendet', 'nicht_freigegeben', 'ungeprueft', 'dosierung_fehlt', 'beschwerde', 'klaeren', 'einschraenkung', 'bouldertag', 'vortag', 'muede', 'bereich', 'abstand', 'termin', 'zurueckgestellt', 'auflage', 'vorstufe', 'unbekannt', 'entfallen', 'nicht_waehlbar', 'merkmale_fehlen'])
    assert.ok('einheiten.eignung.' + g in d, g)
  for (const g of ['null_wdh', 'wdh_saetze', 'null_dauer', 'intervall_ohne_haltezeit', 'intervall_ohne_entlastung', 'griff_ohne_seite', 'griff_falsche_seite']) assert.ok('einheiten.widerspruch.' + g in d, g)
})
