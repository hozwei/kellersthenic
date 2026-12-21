// Paket C (Abgleich L13): Grabsteine eigener Übungen. Sie zählen 30 Tage gegen die Grenze; danach entfernt die Aufbewahrung
// sie oder verschlankt sie, wenn der Coach des Besitzers sie für den Verlauf (Einheiten der letzten VERLAUF_TAGE) oder eine
// Vorlage braucht; alte Grabsteine sind je Person begrenzt. Wiederherstellen eines alten Grabsteins ist eine neue Zeile.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { umgebung, anfrage, anmelden, adminCookie } from './hilfe.js'
import { GRENZEN, gezaehlt } from '../server/module/abgleich.js'
import { aufraeumen, FRISTEN } from '../server/aufbewahrung.js'
import { VERLAUF_TAGE } from '../gemeinsam/coach/index.js'

const uuid = () => crypto.randomUUID()
const eigene = (name, daten = {}) => ({ name, status: 'privat', muskeln_primaer: ['latissimus'], muskeln_sekundaer: [], funktionen: [], orte: [],
  daten: { art: 'kraft', seite: 'beidseitig', level: 2, technik: 3, start: 'Lange Beschreibung '.repeat(50), dos: ['a', 'b'], ...daten } })

test('Grabsteine eigener Übungen: Zählung, Aufbewahrung, Verschlanken, Obergrenze', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const { app, pool } = u
  const admin = await adminCookie(app)
  const neu = async (name) => {
    const r = await anfrage(app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name, anzeigename: name } })
    const c = await anmelden(app, name, r.json.passwort)
    return { id: r.json.benutzer.id, cookie: (await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: c, daten: { alt: r.json.passwort, neu: 'Training-Passwort-9' } })).cookie }
  }
  const ab = (wer, aenderungen) => anfrage(app, 'POST', '/api/v1/abgleich', { cookie: wer.cookie, daten: { seit: 0, aenderungen } })
  const status = async (wer, aenderungen) => (await ab(wer, aenderungen)).json.ergebnisse.map(e => e.fehler ?? e.status)
  const zeile = async (id) => (await pool.query('SELECT * FROM eigene_uebung WHERE id = $1', [id])).rows[0]
  const altern = (ids, tage) => pool.query(`UPDATE eigene_uebung SET geloescht_am = now() - make_interval(days => $2) WHERE id = ANY($1)`, [ids, tage])

  assert.equal(GRENZEN.tabellen.eigene_uebung.grabsteine.tage, FRISTEN.grabstein, 'dieselbe Frist wie alle Grabsteine')
  const anna = await neu('anna'), bert = await neu('bert')

  // A: nirgends gebraucht; B: in einer Einheit von heute; C: in einer Vorlage; D: nur in einer Einheit vor dem Zeitraum des Coachs;
  // X: nur in einer gelöschten Vorlage
  const [A, B, C, D, X] = [uuid(), uuid(), uuid(), uuid(), uuid()]
  const vorlageX = uuid()
  const einheitNeu = uuid(), einheitAlt = uuid()
  const begonnen = (tage) => new Date(Date.now() - tage * 86_400_000).toISOString()
  const einheit = (tage) => ({ quelle: 'frei', vorlage_id: null, vorlage_version: null, name: 'Runde', ort_id: null, begonnen_am: begonnen(tage), beendet_am: null, regelversion: null, katalogstand: '1.0', notiz: null })
  const eu = (einheitId, id) => ({ einheit_id: einheitId, reihenfolge: 0, uebung_quelle: 'eigene', uebung_id: id, uebung_version: null, name: 'Meine', soll: { saetze: 2, wiederholungen: 8 }, notiz: null })
  const vorlage = { name: 'Mit eigener', art: 'einheit', ort_id: null, entwurf: false, notiz: null, bloecke: [{ art: 'uebung', uebung_quelle: 'eigene', uebung_id: C, name: 'C', soll: { saetze: 1, wiederholungen: 5 } }] }
  assert.deepEqual(await status(anna, [
    ...[A, B, C, D].map((id, i) => ({ tabelle: 'eigene_uebung', id, daten: eigene('Übung ' + 'ABCD'[i]) })),
    { tabelle: 'einheit', id: einheitNeu, daten: einheit(0) }, { tabelle: 'einheit', id: einheitAlt, daten: einheit(VERLAUF_TAGE + 5) },
    { tabelle: 'einheit_uebung', id: uuid(), daten: eu(einheitNeu, B) }, { tabelle: 'einheit_uebung', id: uuid(), daten: eu(einheitAlt, D) },
    { tabelle: 'vorlage', id: uuid(), daten: vorlage },
    { tabelle: 'eigene_uebung', id: X, daten: eigene('Übung X') },
    { tabelle: 'vorlage', id: vorlageX, daten: { ...vorlage, bloecke: [{ ...vorlage.bloecke[0], uebung_id: X }] } }
  ]), Array(11).fill('ok'))
  assert.deepEqual(await status(anna, [{ tabelle: 'vorlage', id: vorlageX, geloescht: true, version_basis: 1 }, { tabelle: 'eigene_uebung', id: X, geloescht: true, version_basis: 1 }]), ['ok', 'ok'])
  // Bert nutzt C nicht (privat); seine Zeile mit derselben ID würde Annas Grabstein nicht halten (fremde gelöschte sieht er nicht)
  assert.deepEqual(await status(anna, [A, B, C, D].map(id => ({ tabelle: 'eigene_uebung', id, geloescht: true, version_basis: 1 }))), Array(4).fill('ok'))

  await t.test('jünger als 30 Tage: bleibt mit Inhalt und zählt', async () => {
    const r = await aufraeumen(pool)
    assert.equal(r.verschlankt, 0)
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM eigene_uebung WHERE benutzer_id = $1', [anna.id])).rows[0].n, 5)
    assert.equal(gezaehlt('eigene_uebung', await zeile(A)), true)
    assert.equal(gezaehlt('messwert', { geloescht_am: new Date(0) }), true, 'andere Tabellen: Grabsteine zählen immer (bis zur Aufbewahrung)')
  })

  await t.test('älter als 30 Tage: nicht gebrauchte entfernt, gebrauchte verschlankt, Stand für Geräte bereinigt', async () => {
    await altern([A, B, C, D, X], 31)
    const vorher = await zeile(B)
    const r = await aufraeumen(pool)
    assert.equal(r.verschlankt, 2)
    assert.equal(r.grabsteine, 3, 'Zahl der entfernten Zeilen (A, D, X), nicht der Personen')
    assert.equal(await zeile(X), undefined, 'eine gelöschte Vorlage hält nicht')
    assert.equal(await zeile(A), undefined, 'A war nirgends')
    assert.equal(await zeile(D), undefined, 'D nur vor dem Zeitraum des Coachs')
    for (const id of [B, C]) {
      const z = await zeile(id)
      assert.deepEqual(z.daten, { art: 'kraft', seite: 'beidseitig', level: 2, technik: 3 }, 'nur, was der Coach liest')
      assert.deepEqual([z.name, z.muskeln_primaer], [id === B ? 'Übung B' : 'Übung C', ['latissimus']])
    }
    const b = await zeile(B)
    assert.ok(b.groesse < vorher.groesse / 3, `kleiner: ${vorher.groesse} → ${b.groesse}`)
    assert.ok(b.version > vorher.version && Number(b.aenderung_nr) > Number(vorher.aenderung_nr), 'Geräte bekommen die neue Fassung')
    assert.equal((await aufraeumen(pool)).verschlankt, 0, 'nur einmal')
    const { rows: [s] } = await pool.query('SELECT bis_nr FROM abgleich_bereinigt WHERE benutzer_id = $1', [anna.id])
    assert.ok(s && Number(s.bis_nr) > 0, 'entfernte Grabsteine im Stand')
    // Der Coach des Besitzers kennt B weiter (frühere Belastung), ohne Fehler
    const v = await anfrage(app, 'POST', '/api/v1/coach/vorschlag', { cookie: anna.cookie, daten: { aktion: 'vorschlag', zone: 'Europe/Berlin' } })
    assert.notEqual(v.status, 500, v.body.slice(0, 300))
  })

  await t.test('Grenze: alte Grabsteine zählen nicht, frische schon; Wiederherstellen eines alten ist eine neue Zeile', async () => {
    const alt = GRENZEN.tabellen.eigene_uebung.zeilen
    GRENZEN.tabellen.eigene_uebung.zeilen = 2
    try {
      const [E, F, G] = [uuid(), uuid(), uuid()]
      assert.deepEqual(await status(anna, [E, F, G].map(id => ({ tabelle: 'eigene_uebung', id, daten: eigene('neu') }))), ['ok', 'ok', 'abgleich.grenze'], 'B und C (alt) zählen nicht')
      assert.deepEqual(await status(anna, [{ tabelle: 'eigene_uebung', id: F, geloescht: true, version_basis: 1 }]), ['ok'])
      assert.deepEqual(await status(anna, [{ tabelle: 'eigene_uebung', id: G, daten: eigene('neu') }]), ['abgleich.grenze'], 'frischer Grabstein zählt (kein Platz durch Löschen und neu Anlegen)')
      const b = await zeile(B)
      assert.deepEqual(await status(anna, [{ tabelle: 'eigene_uebung', id: B, version_basis: b.version, daten: eigene('zurück') }]), ['abgleich.grenze'], 'alter Grabstein zurück = neue Zeile')
      assert.ok((await zeile(B)).geloescht_am, 'bleibt gelöscht')
      // Platz schaffen: der frische Grabstein F altert, dann geht das Wiederherstellen
      await altern([F], 31)
      assert.deepEqual(await status(anna, [{ tabelle: 'eigene_uebung', id: B, version_basis: b.version, daten: eigene('zurück') }]), ['ok'])
      assert.equal((await zeile(B)).geloescht_am, null)
      // Byte zählen auch bei alten Grabsteinen: einen alten Grabstein (gelöscht bleibend oder zurückgeholt) wieder füllen
      // geht nur im Rahmen der Byte-Grenze (Prüfbericht Paket C, Befund 1)
      GRENZEN.tabellen.eigene_uebung.zeilen = 10
      const byteAlt = GRENZEN.tabellen.eigene_uebung.byte
      const { rows: [m] } = await pool.query(`SELECT coalesce(sum(groesse), 0)::int AS n FROM eigene_uebung WHERE benutzer_id = $1`, [anna.id])
      GRENZEN.tabellen.eigene_uebung.byte = m.n + 100
      try {
        const c = await zeile(C)
        assert.deepEqual(await status(anna, [{ tabelle: 'eigene_uebung', id: C, geloescht: true, version_basis: c.version, daten: eigene('C voll') }]), ['abgleich.grenze'], 'gelöscht bleibend füllen')
        assert.ok((await zeile(C)).groesse === c.groesse, 'unverändert')
        assert.deepEqual(await status(anna, [{ tabelle: 'eigene_uebung', id: C, version_basis: c.version, daten: eigene('C zurück') }]), ['abgleich.grenze'], 'zurückholen mit Inhalt')
        // zurückholen ohne Zuwachs (gleicher Inhalt wie der verschlankte) geht: es ist nur eine neue Zeile
        const schlank = { name: c.name, status: c.status, muskeln_primaer: c.muskeln_primaer, muskeln_sekundaer: c.muskeln_sekundaer, funktionen: c.funktionen, orte: c.orte, daten: c.daten }
        assert.deepEqual(await status(anna, [{ tabelle: 'eigene_uebung', id: C, version_basis: c.version, daten: schlank }]), ['ok'])
        assert.equal((await zeile(C)).geloescht_am, null)
      } finally { GRENZEN.tabellen.eigene_uebung.byte = byteAlt }
    } finally { GRENZEN.tabellen.eigene_uebung.zeilen = alt }
  })

  await t.test('Obergrenze alter Grabsteine je Person: die ältesten gehen', async () => {
    // Bert: drei gebrauchte alte Grabsteine, Grenze 2
    const ids = [uuid(), uuid(), uuid()], einheitB = uuid()
    assert.deepEqual(await status(bert, [...ids.map(id => ({ tabelle: 'eigene_uebung', id, daten: eigene('B') })), { tabelle: 'einheit', id: einheitB, daten: einheit(1) },
      ...ids.map(id => ({ tabelle: 'einheit_uebung', id: uuid(), daten: eu(einheitB, id) }))]), Array(7).fill('ok'))
    assert.deepEqual(await status(bert, ids.map(id => ({ tabelle: 'eigene_uebung', id, geloescht: true, version_basis: 1 }))), Array(3).fill('ok'))
    await altern([ids[0]], 50); await altern([ids[1]], 40); await altern([ids[2]], 35)
    const alt = GRENZEN.tabellen.eigene_uebung.grabsteine.zeilen
    GRENZEN.tabellen.eigene_uebung.grabsteine.zeilen = 2
    try {
      await aufraeumen(pool)
      assert.deepEqual(await Promise.all(ids.map(async id => !!(await zeile(id)))), [false, true, true], 'der älteste ist weg')
      assert.ok(await zeile(C), 'je Person: Annas Übung C bleibt')
    } finally { GRENZEN.tabellen.eigene_uebung.grabsteine.zeilen = alt }
  })
})
