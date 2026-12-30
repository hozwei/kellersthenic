// Offline-Abgleich: Schreiben, Idempotenz, Konflikte ohne Verlust, fremde Daten, Grabsteine, Seiten; Offline-Dateien des Katalogs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { umgebung, anfrage, anmelden, adminCookie } from './hilfe.js'
import { aenderungenLesen, korbSchreiben } from '../server/module/abgleich.js'

const uuid = () => crypto.randomUUID()

test('Interner Abgleich lehnt unbekannte Tabellen einzeln ab und verarbeitet den restlichen Korb', async t => {
  const u = await umgebung()
  t.after(() => u.ende())
  const c = await u.pool.connect()
  try {
    await c.query('BEGIN')
    const korb = ['messwert', 'unbekannt', 'ziel', 'constructor'].map(tabelle => ({ tabelle, id: uuid(), geloescht: true }))
    const antwort = await korbSchreiben(c, {}, uuid(), korb)
    assert.deepEqual(antwort.map(r => r.id), korb.map(e => e.id))
    assert.deepEqual(antwort.map(r => r.fehler ?? r.status), ['ok', 'abgleich.schema', 'ok', 'abgleich.schema'])
  } finally {
    await c.query('ROLLBACK')
    c.release()
  }
})

const eintrag = (id, name, extra = {}) => ({
  id, name, level: 2, technik: 2, seite: 'Beidseitig', start: 'Start', version: { aufgenommen: '1.0', geaendert: '1.0' },
  muskeln: { primaer: ['brust'], sekundaer: [], stabilisierend: [] }, quellenbezug: { geheim: 'nicht in die App' },
  umgebung: { geraet: 'none', keller: 'Grundsätzlich möglich', garten: 'Grundsätzlich möglich', ort_moeglich: ['drinnen', 'draußen'], bank: null },
  phasen: [{ nr: 1, phase: 'Ab', bewegung: 'runter', tempo: '2 s', atmung: 'Atme ein', kamera: 'x' }],
  ordnung: { grund_id: 'GRU-001', grunduebung: 'Testgruppe', bereich: 'Drücken', variante: 'V', liste: 'Auswahl', reihenfolge: Number(id.slice(4)) }, ...extra
})
async function katalog() {
  const o = await mkdtemp(join(tmpdir(), 'ks-abgl-kat-'))
  const liste = Array.from({ length: 60 }, (_, i) => eintrag('UEB-' + String(i + 1).padStart(6, '0'), 'Übung ' + (i + 1)))
  await writeFile(join(o, 'Katalog.json'), JSON.stringify(liste))
  await writeFile(join(o, 'Grunduebungen.json'), JSON.stringify({ version: '1.0', stand: '2026-12-20', grunduebungen: [{ id: 'GRU-001', name: 'Testgruppe', bereich: 'Drücken', varianten: [] }], archiv: [] }))
  await writeFile(join(o, 'Begriffe.json'), JSON.stringify({ muskel: { brust: 'Brust' }, geraet: { none: { name: 'Ohne Geräte' } } }))
  return o
}
async function benutzerAnlegen(app, admin, name) {
  const r = await anfrage(app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name, anzeigename: name } })
  assert.equal(r.status, 201)
  const c = await anmelden(app, name, r.json.passwort)
  const w = await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: c, daten: { alt: r.json.passwort, neu: 'Training-Passwort-9' } })
  assert.equal(w.status, 200)
  return { cookie: w.cookie, id: r.json.benutzer.id }
}

test('Abgleich: schreiben, doppelt senden, Konflikte, fremde Daten, Löschen', async (t) => {
  const modelle = await mkdtemp(join(tmpdir(), 'ks-modelle-'))
  await mkdir(join(modelle, 'Figuren'))
  await writeFile(join(modelle, 'index.html'), '<!doctype html>')
  await writeFile(join(modelle, 'offline.json'), JSON.stringify({ kern: ['index.html', '../geheim', 'Figuren/a.0123456789ab.glb'], animationen: { latzug: ['Uebungen/x.bin'], 'BÖSE': ['y'] } }))
  const u = await umgebung({ KS_MODELLE_ORDNER: modelle }, { katalog: await katalog() })
  t.after(() => u.ende())
  const { app } = u
  const admin = await adminCookie(app)
  const anna = await benutzerAnlegen(app, admin, 'anna')
  const bert = await benutzerAnlegen(app, admin, 'bert')
  const ab = (cookie, seit, aenderungen) => anfrage(app, 'POST', '/api/v1/abgleich', { cookie, daten: { seit, aenderungen } })

  await t.test('Rechte und Herkunft', async () => {
    assert.equal((await anfrage(app, 'POST', '/api/v1/abgleich', { daten: { seit: 0, aenderungen: [] } })).status, 401)
    assert.equal((await anfrage(app, 'POST', '/api/v1/abgleich', { cookie: anna.cookie, origin: 'https://boese.example', daten: { seit: 0, aenderungen: [] } })).status, 403)
    assert.equal((await ab(anna.cookie, 0, [{ tabelle: 'unbekannt', id: uuid() }])).status, 400)
  })

  const ids = { einheit: uuid(), uebung: uuid(), satz1: uuid(), satz2: uuid(), mess: uuid(), vorlage: uuid() }
  const jetzt = new Date('2026-12-20T10:00:00Z')
  const z = (s) => new Date(jetzt.getTime() + s * 1000).toISOString()
  const einheit = { quelle: 'vorlage', vorlage_id: ids.vorlage, vorlage_version: 1, name: 'Kraftrunde', ort_id: null, begonnen_am: z(0), beendet_am: null, regelversion: null, katalogstand: '1.0', notiz: null }
  const uebung = { einheit_id: ids.einheit, reihenfolge: 0, uebung_quelle: 'katalog', uebung_id: 'UEB-000003', uebung_version: '1.0', name: 'Übung 3', soll: { saetze: 2, wiederholungen: 8 }, notiz: null }
  const satz = (nr) => ({ einheit_uebung_id: ids.uebung, nr, seite: null, wiederholungen: 8, last_kg: 12.5, dauer_s: null, strecke_m: null, erledigt_am: z(60 * nr) })
  const vorlage = { name: 'Kraftrunde', art: 'einheit', ort_id: null, entwurf: false, notiz: null, bloecke: [{ art: 'uebung', uebung_quelle: 'katalog', uebung_id: 'UEB-000003', name: 'Übung 3', soll: { saetze: 2, wiederholungen: 8 } }, { art: 'pause', dauer_s: 120 }] }
  const profil = { geburtsjahr: 1985, groesse_cm: 181.5, erfahrung: 'regelmaessig', bouldern: true, einschraenkungen: ['schulter_vorne'], beschwerden: ['B-S'], auflagen: ['A-HILFE'], notiz: null }
  const erst = [
    // Kinder vor Eltern gesendet: der Server ordnet selbst.
    { tabelle: 'satz', id: ids.satz1, daten: satz(1), geaendert_geraet: z(61) },
    { tabelle: 'rueckmeldung', id: ids.uebung, daten: { wert: 'zu_einfach', notiz: null }, geaendert_geraet: z(200) },
    { tabelle: 'einheit_uebung', id: ids.uebung, daten: uebung, geaendert_geraet: z(1) },
    { tabelle: 'einheit', id: ids.einheit, daten: einheit, geaendert_geraet: z(0) },
    { tabelle: 'vorlage', id: ids.vorlage, daten: vorlage, geaendert_geraet: z(-100) },
    { tabelle: 'messwert', id: ids.mess, daten: { art: 'gewicht', wert: 78.4, einheit: 'kg', gemessen_am: z(-50), notiz: null }, geaendert_geraet: z(-50) },
    { tabelle: 'profil', id: anna.id, daten: profil, geaendert_geraet: z(-200) }
  ]
  let stand
  await t.test('Erster Abgleich legt alles an', async () => {
    const r = await ab(anna.cookie, 0, erst)
    assert.equal(r.status, 200, r.body)
    assert.deepEqual(r.json.ergebnisse.map(e => e.status), Array(7).fill('ok'))
    assert.equal(r.json.aenderungen.length, 7)
    assert.equal(r.json.mehr, false)
    const s = r.json.aenderungen.find(a => a.tabelle === 'satz')
    assert.equal(s.daten.last_kg, 12.5)
    assert.equal(s.version, 1)
    assert.deepEqual(r.json.aenderungen.find(a => a.tabelle === 'profil').daten, { ...profil, messwerte: [], hoehepunkte: {} }, 'Felder aus 0013 mit Voreinstellung')
    stand = r.json.stand
    assert.ok(stand > 0)
  })

  await t.test('Dieselbe Änderung zweimal gesendet ändert nichts', async () => {
    const r = await ab(anna.cookie, stand, erst)
    assert.deepEqual(r.json.ergebnisse.map(e => e.status), Array(7).fill('ok'))
    assert.equal(r.json.aenderungen.length, 0, 'keine neue Änderungsnummer')
    assert.equal(r.json.stand, stand)
    assert.equal(r.json.konflikte, 0)
    assert.equal((await ab(anna.cookie, stand, [erst[0], erst[0]])).status, 400, 'gleiche ID in einer Anfrage')
    // Älterer App-Stand ohne die Felder aus Migration 0006: Beschwerden und bestätigte Auflagen bleiben erhalten.
    const { beschwerden, auflagen, ...alt } = profil
    const r2 = await ab(anna.cookie, stand, [{ tabelle: 'profil', id: anna.id, version_basis: 1, daten: alt }])
    assert.equal(r2.json.ergebnisse[0].status, 'ok'); assert.equal(r2.json.aenderungen.length, 0, 'unverändert')
    assert.deepEqual([r2.json.ergebnisse[0].zeile.daten.beschwerden, r2.json.ergebnisse[0].zeile.daten.auflagen], [beschwerden, auflagen])
    assert.equal((await ab(anna.cookie, stand, [{ tabelle: 'profil', id: anna.id, version_basis: 1, daten: { ...profil, auflagen: ['A-UNSINN!'] } }])).json.ergebnisse[0].fehler, 'abgleich.schema')
  })

  await t.test('Änderung auf bekannter Version, dann gleichzeitige Änderungen', async () => {
    const r = await ab(anna.cookie, stand, [{ tabelle: 'satz', id: ids.satz1, version_basis: 1, daten: { ...satz(1), wiederholungen: 9 }, geaendert_geraet: z(300) }])
    assert.equal(r.json.ergebnisse[0].status, 'ok')
    assert.equal(r.json.ergebnisse[0].zeile.version, 2)
    // Gerät A (später) und Gerät B (früher) kennen beide nur Version 2.
    const a = await ab(anna.cookie, 0, [{ tabelle: 'satz', id: ids.satz1, version_basis: 2, daten: { ...satz(1), wiederholungen: 10 }, geaendert_geraet: z(500) }])
    assert.equal(a.json.ergebnisse[0].status, 'ok')
    const b = await ab(anna.cookie, 0, [{ tabelle: 'satz', id: ids.satz1, version_basis: 2, daten: { ...satz(1), wiederholungen: 11 }, geaendert_geraet: z(400) }])
    assert.equal(b.json.ergebnisse[0].status, 'konflikt')
    assert.equal(b.json.ergebnisse[0].zeile.daten.wiederholungen, 10, 'spätere Gerätezeit gewinnt')
    const c = await ab(anna.cookie, 0, [{ tabelle: 'satz', id: ids.satz1, version_basis: 2, daten: { ...satz(1), wiederholungen: 12 }, geaendert_geraet: z(600) }])
    assert.equal(c.json.ergebnisse[0].status, 'konflikt')
    assert.equal(c.json.ergebnisse[0].zeile.daten.wiederholungen, 12, 'noch spätere Gerätezeit gewinnt gegen den Stand des Servers')
    assert.equal(c.json.konflikte, 2)
    const k = await anfrage(app, 'GET', '/api/v1/ich/konflikte', { cookie: anna.cookie })
    assert.deepEqual(k.json.map(x => [x.gewinner, x.unterlegen.wiederholungen]).sort(), [['geraet', 10], ['server', 11]])
    assert.equal((await anfrage(app, 'GET', '/api/v1/ich/konflikte', { cookie: bert.cookie })).json.length, 0)
    await anfrage(app, 'POST', '/api/v1/ich/konflikte/gesehen', { cookie: anna.cookie, daten: { ids: k.json.map(x => x.id) } })
    assert.equal((await anfrage(app, 'GET', '/api/v1/ich/konflikte', { cookie: anna.cookie })).json.length, 0)
  })

  await t.test('Fremde Daten: nicht lesen, nicht überschreiben, nicht anhängen', async () => {
    const r = await ab(bert.cookie, 0, [
      { tabelle: 'satz', id: ids.satz1, daten: satz(1), version_basis: 99 },
      { tabelle: 'einheit_uebung', id: uuid(), daten: uebung },
      { tabelle: 'profil', id: anna.id, daten: profil },
      { tabelle: 'rueckmeldung', id: ids.uebung, daten: { wert: 'erledigt', notiz: null } },
      { tabelle: 'messwert', id: ids.mess, geloescht: true }
    ])
    assert.deepEqual(r.json.ergebnisse.map(e => e.fehler), ['abgleich.fremd', 'abgleich.fremd', 'abgleich.fremd', 'abgleich.fremd', 'abgleich.fremd'])
    assert.equal(r.json.aenderungen.length, 0, 'Bert sieht nichts von Anna')
    const anna0 = await ab(anna.cookie, 0, [])
    assert.equal(anna0.json.aenderungen.find(a => a.id === ids.mess).geloescht, false)
    assert.equal(anna0.json.aenderungen.find(a => a.tabelle === 'satz' && a.id === ids.satz1).daten.wiederholungen, 12)
  })

  await t.test('Löschen, was der Server nie hatte (ohne Netz begonnen und verworfen), ist in jeder Tabelle erledigt', async () => {
    const e = uuid(), eu = uuid()
    const r = await ab(anna.cookie, 0, [['einheit', e], ['einheit_uebung', eu], ['satz', uuid()], ['rueckmeldung', eu], ['messwert', uuid()]].map(([tabelle, id]) => ({ tabelle, id, version_basis: null, daten: null, geloescht: true, geaendert_geraet: z(5) })))
    assert.deepEqual(r.json.ergebnisse.map(x => [x.tabelle, x.fehler ?? x.status, x.zeile]), ['einheit', 'einheit_uebung', 'satz', 'rueckmeldung', 'messwert'].map(x => [x, 'ok', null]))
  })

  await t.test('Schemafehler betreffen nur den Eintrag', async () => {
    const neu = uuid()
    const r = await ab(anna.cookie, 0, [
      { tabelle: 'messwert', id: uuid(), daten: { art: 'gewicht', wert: 70, einheit: 'cm', gemessen_am: z(0), notiz: null } },
      { tabelle: 'messwert', id: uuid(), daten: { art: 'gewicht', wert: 70, einheit: 'kg', gemessen_am: z(0), notiz: null, mehr: 1 } },
      { tabelle: 'einheit_uebung', id: uuid(), daten: { ...uebung, uebung_id: 'UEB-999999' } },
      { tabelle: 'einheit_uebung', id: uuid(), daten: { ...uebung, uebung_quelle: 'frei' } },
      { tabelle: 'satz', id: uuid(), daten: { ...satz(1), einheit_uebung_id: uuid() } },
      { tabelle: 'messwert', id: neu, daten: { art: 'umfang_taille', wert: 84, einheit: 'cm', gemessen_am: z(0), notiz: null } }
    ])
    assert.deepEqual(r.json.ergebnisse.map(e => e.fehler ?? e.status), ['abgleich.schema', 'abgleich.schema', 'abgleich.bezug_fehlt', 'abgleich.schema', 'abgleich.bezug_fehlt', 'ok'])
  })

  await t.test('Prüfbericht S4: NUL in Text oder JSON und andere Datenfehler der Datenbank betreffen nur den Eintrag', async () => {
    const mess = (wert, notiz) => ({ tabelle: 'messwert', id: uuid(), daten: { art: 'gewicht', wert, einheit: 'kg', gemessen_am: z(0), notiz } })
    // Ohne Prüfung bräche PostgreSQL mit 22021 (Text) bzw. 22P05 (JSON) die ganze Transaktion ab; das Gerät sendete denselben
    // Teil immer wieder und der Abgleich des Kontos stünde.
    const r = await ab(anna.cookie, 0, [mess(70, 'a\u0000b'), { tabelle: 'vorlage', id: uuid(), daten: { ...vorlage, bloecke: [{ art: 'hinweis', text: 'x\u0000' }] } },
      { tabelle: 'entscheidung', id: uuid(), daten: { zeit: z(0), art: 'VORSCHLAG', regelversion: '1.7', katalogstand: null, grund: 'test.nul', daten: { 'k\u0000': 1 }, einheit_id: null, zurueckgezogen_am: null } },
      mess(71, null)])
    assert.equal(r.status, 200, r.body)
    assert.deepEqual(r.json.ergebnisse.map(e => e.fehler ?? e.status), ['abgleich.schema', 'abgleich.schema', 'abgleich.schema', 'ok'])
    // Rückfall: jeder Datenfehler der Datenbank (SQLSTATE-Klasse 22) lehnt nur den Eintrag ab
    await u.pool.query(`CREATE FUNCTION probe_datenfehler() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.notiz = 'probe' THEN RAISE EXCEPTION 'probe' USING ERRCODE = '22023'; END IF; RETURN NEW; END $$`)
    await u.pool.query('CREATE TRIGGER probe_datenfehler BEFORE INSERT OR UPDATE ON messwert FOR EACH ROW EXECUTE FUNCTION probe_datenfehler()')
    try {
      const r2 = await ab(anna.cookie, 0, [mess(70, 'probe'), mess(72, null)])
      assert.equal(r2.status, 200, r2.body)
      assert.deepEqual(r2.json.ergebnisse.map(e => e.fehler ?? e.status), ['abgleich.schema', 'ok'])
    } finally { await u.pool.query('DROP TRIGGER probe_datenfehler ON messwert; DROP FUNCTION probe_datenfehler()') }
  })

  await t.test('Geräteauswahl: zweites Gerät mit eigener ID trifft dieselbe Zeile', async () => {
    const o = await anfrage(app, 'POST', '/api/v1/orte', { cookie: admin, daten: { name: 'Keller', katalog_ort: 'keller' } })
    const g = await anfrage(app, 'POST', '/api/v1/geraete', { cookie: admin, daten: { ort_id: o.json.id, typ: 'kurzhanteln', name: 'Hanteln' } })
    assert.equal(g.status, 201)
    const best = await anfrage(app, 'GET', '/api/v1/geraete', { cookie: anna.cookie })
    const f = best.json.orte[0].geraete[0].funktionen[0].id
    const r1 = await ab(anna.cookie, 0, [{ tabelle: 'geraeteauswahl', id: uuid(), daten: { ausfuehrung_id: f, gewaehlt: true }, geaendert_geraet: z(0) }])
    const r2 = await ab(anna.cookie, 0, [{ tabelle: 'geraeteauswahl', id: uuid(), daten: { ausfuehrung_id: f, gewaehlt: false }, geaendert_geraet: z(10) }])
    assert.equal(r1.json.ergebnisse[0].status, 'ok')
    assert.equal(r2.json.ergebnisse[0].status, 'konflikt')
    assert.equal(r2.json.ergebnisse[0].zeile.id, r1.json.ergebnisse[0].zeile.id)
    assert.equal(r2.json.ergebnisse[0].zeile.daten.gewaehlt, false)
    assert.equal((await anfrage(app, 'GET', '/api/v1/geraete', { cookie: anna.cookie })).json.orte[0].geraete[0].funktionen[0].gewaehlt, false)
  })

  await t.test('Löschen als Grabstein samt Kindern, Seiten der Änderungen', async () => {
    const vorher = (await ab(anna.cookie, 0, [])).json.stand
    const r = await ab(anna.cookie, vorher, [{ tabelle: 'einheit', id: ids.einheit, geloescht: true, geaendert_geraet: z(900), version_basis: 1 }])
    assert.equal(r.json.ergebnisse[0].status, 'ok')
    const weg = r.json.aenderungen.filter(a => a.geloescht).map(a => a.tabelle).sort()
    assert.deepEqual(weg, ['einheit', 'einheit_uebung', 'rueckmeldung', 'satz'])
    // Ein Satz, der offline nach dem Löschen der Einheit erfasst wurde, kommt als Grabstein an (nichts Halbes bleibt sichtbar).
    const spaet = await ab(anna.cookie, 0, [{ tabelle: 'satz', id: ids.satz2, daten: satz(2), geaendert_geraet: z(950) }])
    assert.equal(spaet.json.ergebnisse[0].zeile.geloescht, true)
    const seiten = await aenderungenLesen(u.pool, anna.id, 0, 3)
    assert.equal(seiten.aenderungen.length, 3)
    assert.equal(seiten.mehr, true)
    const weiter = await aenderungenLesen(u.pool, anna.id, seiten.stand, 1000)
    const alle = (await aenderungenLesen(u.pool, anna.id, 0, 1000)).aenderungen
    assert.deepEqual([...seiten.aenderungen, ...weiter.aenderungen].map(a => a.id + a.tabelle), alle.map(a => a.id + a.tabelle))
  })

  await t.test('Wiederherstellen holt mitgelöschte Kinder zurück, feste ID nach Grabstein ohne Konflikt', async () => {
    const e2 = uuid(), u2 = uuid(), s2 = uuid(), s3 = uuid()
    const neu = await ab(anna.cookie, 0, [
      { tabelle: 'einheit', id: e2, daten: { ...einheit, vorlage_id: null, quelle: 'frei' }, geaendert_geraet: z(1000) },
      { tabelle: 'einheit_uebung', id: u2, daten: { ...uebung, einheit_id: e2 }, geaendert_geraet: z(1001) },
      { tabelle: 'satz', id: s2, daten: { ...satz(1), einheit_uebung_id: u2 }, geaendert_geraet: z(1002) },
      { tabelle: 'rueckmeldung', id: u2, daten: { wert: 'erledigt', notiz: null }, geaendert_geraet: z(1003) }
    ])
    assert.deepEqual(neu.json.ergebnisse.map(e => e.status), ['ok', 'ok', 'ok', 'ok'])
    // Gerät A löscht die Einheit, Gerät B erfasst ohne Netz einen weiteren Satz und ändert die Einheit später.
    assert.equal((await ab(anna.cookie, 0, [{ tabelle: 'einheit', id: e2, geloescht: true, version_basis: 1, geaendert_geraet: z(1100) }])).json.ergebnisse[0].status, 'ok')
    const b = await ab(anna.cookie, 0, [
      { tabelle: 'einheit', id: e2, daten: { ...einheit, vorlage_id: null, quelle: 'frei', notiz: 'weiter' }, version_basis: 1, geaendert_geraet: z(1200) },
      { tabelle: 'satz', id: s3, daten: { ...satz(2), einheit_uebung_id: u2 }, geaendert_geraet: z(1150) }
    ])
    assert.equal(b.json.ergebnisse[0].status, 'konflikt', 'spätere Änderung gewinnt gegen das Löschen')
    const sicht = new Map(b.json.aenderungen.map(a => [a.tabelle + a.id, a.geloescht]))
    assert.equal(sicht.get('einheit' + e2), false)
    assert.equal(sicht.get('einheit_uebung' + u2), false, 'mitgelöschte Übung ist wieder da')
    assert.equal(sicht.get('satz' + s2), false)
    assert.equal(sicht.get('satz' + s3), false, 'offline unter der gelöschten Einheit erfasster Satz kommt mit zurück')
    assert.equal(sicht.get('rueckmeldung' + u2), false)
    // Rückmeldung aus, abgleichen, wieder an (das Gerät hat die Zeile vergessen): kein Konflikt.
    const vorher = (await ab(anna.cookie, 0, [])).json.konflikte
    const rm = b.json.aenderungen.find(a => a.tabelle === 'rueckmeldung' && a.id === u2)
    await ab(anna.cookie, 0, [{ tabelle: 'rueckmeldung', id: u2, geloescht: true, version_basis: rm.version, geaendert_geraet: z(1300) }])
    const wieder = await ab(anna.cookie, 0, [{ tabelle: 'rueckmeldung', id: u2, daten: { wert: 'zu_schwer', notiz: null }, geaendert_geraet: z(1250) }])
    assert.equal(wieder.json.ergebnisse[0].status, 'ok')
    assert.equal(wieder.json.ergebnisse[0].zeile.daten.wert, 'zu_schwer')
    assert.equal(wieder.json.konflikte, vorher)
  })

  await t.test('Daten eines anderen Kontos auf dem Gerät werden nicht übernommen', async () => {
    const r = await anfrage(app, 'POST', '/api/v1/abgleich', { cookie: bert.cookie, daten: { seit: 0, benutzer_id: anna.id, aenderungen: [{ tabelle: 'messwert', id: uuid(), daten: { art: 'gewicht', wert: 70, einheit: 'kg', gemessen_am: z(0), notiz: null } }] } })
    assert.equal(r.status, 409)
    assert.equal((await ab(bert.cookie, 0, [])).json.aenderungen.length, 0)
  })

  await t.test('Ort löschen leert ort_id in Vorlagen mit neuer Änderungsnummer', async () => {
    const o = await anfrage(app, 'POST', '/api/v1/orte', { cookie: admin, daten: { name: 'Garage' } })
    const v = uuid()
    const r = await ab(anna.cookie, 0, [{ tabelle: 'vorlage', id: v, daten: { ...vorlage, ort_id: o.json.id }, geaendert_geraet: z(0) }])
    const stand = r.json.stand
    assert.equal((await anfrage(app, 'DELETE', '/api/v1/orte/' + o.json.id, { cookie: admin })).status, 204)
    const n = await ab(anna.cookie, stand, [])
    assert.equal(n.json.aenderungen.find(a => a.id === v).daten.ort_id, null)
  })

  await t.test('Admins sehen die Daten anderer (mit Protokoll), Benutzer nicht', async () => {
    assert.equal((await anfrage(app, 'GET', `/api/v1/benutzer/${anna.id}/daten`, { cookie: bert.cookie })).status, 403)
    const r = await anfrage(app, 'GET', `/api/v1/benutzer/${anna.id}/daten`, { cookie: admin })
    assert.equal(r.status, 200)
    assert.equal(r.json.profil[0].daten.geburtsjahr, 1985)
    assert.equal(r.json.anzahl.vorlage, r.json.vorlage.length)
    assert.ok(r.json.konflikte.length >= 2)
    const { rows } = await u.pool.query(`SELECT count(*)::int AS n FROM protokoll WHERE aktion = 'benutzer.daten_angesehen' AND ziel = $1`, [anna.id])
    assert.equal(rows[0].n, 1)
  })

  await t.test('Offline-Dateien: Übersicht und Blöcke zu 50 mit Prüfsumme, 3D-Liste geprüft', async () => {
    const r = await anfrage(app, 'GET', '/api/v1/offline', { cookie: anna.cookie })
    assert.equal(r.status, 200, r.body)
    assert.equal(r.json.katalog.bloecke.length, 2)
    assert.equal(r.json.verfuegbar.length, 60)
    assert.deepEqual(r.json.dreid.kern, ['/3d/index.html', '/3d/Figuren/a.0123456789ab.glb'], 'Pfade mit .. fallen weg')
    assert.deepEqual(Object.keys(r.json.dreid.animationen), ['latzug'])
    const ue = await anfrage(app, 'GET', r.json.katalog.uebersicht, { cookie: anna.cookie })
    assert.match(ue.headers['cache-control'], /immutable/)
    assert.equal(ue.json.uebungen.length, 60)
    assert.equal(ue.json.uebungen[55].block, 1)
    const gz = await app.inject({ method: 'GET', url: r.json.katalog.bloecke[1], headers: { cookie: anna.cookie, 'accept-encoding': 'gzip' } })
    assert.equal(gz.headers['content-encoding'], 'gzip')
    const block = JSON.parse(gunzipSync(gz.rawPayload).toString())
    assert.equal(block.length, 10)
    assert.equal(block[0].phasen[0].bewegung, 'runter')
    assert.equal(block[0].phasen[0].atmung, 'Atme ein')
    assert.equal(block[0].quellenbezug, undefined)
    assert.equal(block[0].phasen[0].kamera, undefined)
    assert.equal((await anfrage(app, 'GET', '/api/v1/offline/katalog/block_000.000000000000.json', { cookie: anna.cookie })).status, 404)
    assert.equal((await anfrage(app, 'GET', r.json.katalog.uebersicht)).status, 401)
    // Ausblenden ändert die Dateien (neue Prüfsumme), die alten sind weg.
    assert.equal((await anfrage(app, 'PUT', '/api/v1/katalog/anpassungen/UEB-000001', { cookie: admin, daten: { ausgeblendet: true } })).status, 200)
    const r2 = await anfrage(app, 'GET', '/api/v1/offline', { cookie: anna.cookie })
    assert.notEqual(r2.json.katalog.uebersicht, r.json.katalog.uebersicht)
    assert.equal(r2.json.verfuegbar.length, 59)
    assert.equal((await anfrage(app, 'GET', r.json.katalog.uebersicht, { cookie: anna.cookie })).status, 404)
  })

  await t.test('Profil gleichzeitig auf zwei Geräten: Beschwerden werden vereinigt (Sicherheitsfilter), der Rest nach Gerätezeit', async () => {
    const c = await benutzerAnlegen(app, admin, 'carla')
    const p = { geburtsjahr: null, groesse_cm: null, erfahrung: null, bouldern: true, einschraenkungen: [], beschwerden: [], auflagen: [], notiz: null }
    const t0 = new Date('2026-12-20T12:00:00Z').getTime(), zt = (s) => new Date(t0 + s * 1000).toISOString()
    assert.equal((await ab(c.cookie, 0, [{ tabelle: 'profil', id: c.id, daten: p, geaendert_geraet: zt(0) }])).json.ergebnisse[0].status, 'ok')
    assert.equal((await ab(c.cookie, 0, [{ tabelle: 'profil', id: c.id, version_basis: 1, daten: { ...p, beschwerden: ['B-K'] }, geaendert_geraet: zt(10) }])).json.ergebnisse[0].status, 'ok')
    const r = await ab(c.cookie, 0, [{ tabelle: 'profil', id: c.id, version_basis: 1, daten: { ...p, beschwerden: ['B-A'], notiz: 'B' }, geaendert_geraet: zt(20) }])
    assert.equal(r.json.ergebnisse[0].status, 'konflikt')
    assert.deepEqual(r.json.ergebnisse[0].zeile.daten.beschwerden, ['B-A', 'B-K']); assert.equal(r.json.ergebnisse[0].zeile.daten.notiz, 'B')
  })

  await t.test('Prüfbericht S1: Beschwerden bleiben auch erhalten, wenn der Server gewinnt (mit und ohne Gerätezeit)', async () => {
    const d = await benutzerAnlegen(app, admin, 'dora')
    const p = { geburtsjahr: null, groesse_cm: null, erfahrung: null, bouldern: true, einschraenkungen: [], beschwerden: [], auflagen: [], notiz: null }
    const t0 = new Date('2026-12-20T09:00:00Z').getTime(), zt = (s) => new Date(t0 + s * 1000).toISOString()
    assert.equal((await ab(d.cookie, 0, [{ tabelle: 'profil', id: d.id, daten: p, geaendert_geraet: zt(0) }])).json.ergebnisse[0].status, 'ok')
    // Tablet ändert um 10:05 das Profil und gleicht zuerst ab
    assert.equal((await ab(d.cookie, 0, [{ tabelle: 'profil', id: d.id, version_basis: 1, daten: { ...p, notiz: 'Tablet' }, geaendert_geraet: zt(3900) }])).json.ergebnisse[0].status, 'ok')
    const vorher = (await ab(d.cookie, 0, [])).json.stand
    // Handy hat ohne Netz um 10:00 eine Beschwerde eingetragen (ältere Gerätezeit): Der Server gewinnt, die Beschwerde bleibt
    const r = await ab(d.cookie, vorher, [{ tabelle: 'profil', id: d.id, version_basis: 1, daten: { ...p, beschwerden: ['B-S'], notiz: 'Handy' }, geaendert_geraet: zt(3600) }])
    assert.equal(r.json.ergebnisse[0].status, 'konflikt')
    assert.deepEqual(r.json.ergebnisse[0].zeile.daten.beschwerden, ['B-S'], 'das Gerät übernimmt die Fassung mit seiner Beschwerde')
    assert.equal(r.json.ergebnisse[0].zeile.daten.notiz, 'Tablet', 'sonst gilt die Fassung des Servers')
    assert.ok(r.json.aenderungen.some(a => a.tabelle === 'profil' && a.daten.beschwerden.includes('B-S')), 'neue Änderungsnummer: andere Geräte bekommen sie')
    const { rows: [s] } = await u.pool.query('SELECT beschwerden, notiz, version FROM profil WHERE id = $1', [d.id])
    assert.deepEqual([s.beschwerden, s.notiz, s.version], [['B-S'], 'Tablet', 3])
    const k = (await anfrage(app, 'GET', '/api/v1/ich/konflikte', { cookie: d.cookie })).json
    assert.deepEqual(k.map(x => [x.gewinner, x.unterlegen.notiz, x.unterlegen.beschwerden]), [['server', 'Handy', ['B-S']]], 'unterlegene Fassung des Geräts bleibt erhalten')
    // Ohne Gerätezeit (der Server gewinnt immer): ebenso vereinigt
    const r2 = await ab(d.cookie, 0, [{ tabelle: 'profil', id: d.id, version_basis: 1, daten: { ...p, beschwerden: ['B-E'] } }])
    assert.equal(r2.json.ergebnisse[0].status, 'konflikt')
    assert.deepEqual(r2.json.ergebnisse[0].zeile.daten.beschwerden, ['B-E', 'B-S'])
    // Kennt der Server die Beschwerden des Geräts schon, entsteht keine neue Fassung
    const v = r2.json.ergebnisse[0].zeile.version
    const r3 = await ab(d.cookie, 0, [{ tabelle: 'profil', id: d.id, version_basis: 1, daten: { ...p, beschwerden: ['B-S'], notiz: 'alt' } }])
    assert.equal(r3.json.ergebnisse[0].status, 'konflikt')
    assert.equal(r3.json.ergebnisse[0].zeile.version, v)
  })
})
