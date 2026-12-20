// Prüfbericht S3 (Code-Review 20.12.2026): Grenzen je Person nach Zeilen und Byte, Seiten des Abgleichs nach Byte, Liste
// der Übungen ohne den Inhalt eigener Übungen, Export mit Mengenprüfung und Zeitraum in der Datenbank, Admin-Ansicht begrenzt.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync, strFromU8 } from 'fflate'
import { umgebung, anfrage, anmelden, adminCookie } from './hilfe.js'
import { GRENZEN, aenderungenLesen } from '../server/module/abgleich.js'
import { sichtbareEigene } from '../server/module/eigene.js'
import { EXPORT_GRENZEN } from '../server/module/export.js'

const uuid = () => crypto.randomUUID()
const eigene = (name, daten = {}) => ({ name, status: 'privat', muskeln_primaer: [], muskeln_sekundaer: [], funktionen: [], orte: [], daten: { art: 'kraft', ...daten } })
const viel = (n, zeichen, laenge) => Array.from({ length: n }, () => zeichen.repeat(laenge))
/** Eigene Übung mit rund 24 KB Text (erlaubt sind je Übung bis 60 KB). */
const gross = (name, extra = {}) => eigene(name, { technik: 3, level: 2, start: 'ü'.repeat(2000), dos: viel(20, 'ä', 500), ...extra })

test('Grenzen je Person, Seiten nach Byte, Listen und Export begrenzt', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const { app, pool } = u
  const admin = await adminCookie(app)
  const neu = async (name) => {
    const r = await anfrage(app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name, anzeigename: name } })
    const c = await anmelden(app, name, r.json.passwort)
    return { id: r.json.benutzer.id, cookie: (await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: c, daten: { alt: r.json.passwort, neu: 'Training-Passwort-9' } })).cookie }
  }
  const ab = (wer, aenderungen, seit = 0) => anfrage(app, 'POST', '/api/v1/abgleich', { cookie: wer.cookie, daten: { seit, aenderungen } })
  const anna = await neu('anna'), bert = await neu('bert'), carl = await neu('carl'), dora = await neu('dora')

  await t.test('eigene Übungen: höchstens einige Hundert je Person, auch innerhalb einer Anfrage; vorhandene bleiben änderbar', async () => {
    const grenze = GRENZEN.tabellen.eigene_uebung.zeilen
    assert.ok(grenze >= 100 && grenze <= 1000, 'einige Hundert')
    const ids = []
    const korb = (n) => Array.from({ length: n }, () => { const id = uuid(); ids.push(id); return { tabelle: 'eigene_uebung', id, daten: eigene('Übung ' + ids.length) } })
    while (ids.length < grenze - 1) assert.ok((await ab(anna, korb(Math.min(300, grenze - 1 - ids.length)))).json.ergebnisse.every(e => e.status === 'ok'))
    const r = await ab(anna, korb(2))
    assert.equal(r.status, 200, r.body.slice(0, 300))
    assert.deepEqual(r.json.ergebnisse.map(e => [e.id, e.fehler ?? e.status]), [[ids.at(-2), 'ok'], [ids.at(-1), 'abgleich.grenze']], 'genau die Übung über der Grenze, auch in derselben Anfrage')
    const w = await ab(anna, [{ tabelle: 'eigene_uebung', id: ids[0], version_basis: 1, daten: eigene('geändert') }])
    assert.equal(w.json.ergebnisse[0].status, 'ok')
  })

  await t.test('Byte je Person und Tabelle: neue Zeilen und Wachstum über der Grenze abgelehnt, Kürzen geht immer', async () => {
    const a = uuid(), b = uuid(), c = uuid(), d = uuid()
    assert.equal((await ab(bert, [{ tabelle: 'eigene_uebung', id: a, daten: gross('A') }])).json.ergebnisse[0].status, 'ok')
    const { rows: [{ groesse: g }] } = await pool.query('SELECT groesse FROM eigene_uebung WHERE id = $1', [a])
    assert.ok(g > 24000 && g < 26000, 'Größe der Text- und JSON-Felder in Byte: ' + g)
    const alt = GRENZEN.tabellen.eigene_uebung.byte
    GRENZEN.tabellen.eigene_uebung.byte = Math.floor(g * 3.5)
    try {
      const r = await ab(bert, [b, c, d].map((id, i) => ({ tabelle: 'eigene_uebung', id, daten: gross('BCD'[i]) })))
      assert.deepEqual(r.json.ergebnisse.map(e => e.fehler ?? e.status), ['ok', 'ok', 'abgleich.grenze'], 'die vierte große Übung übersteigt die Grenze')
      assert.equal((await ab(bert, [{ tabelle: 'eigene_uebung', id: a, version_basis: 1, daten: eigene('A kurz') }])).json.ergebnisse[0].status, 'ok', 'kürzen')
      assert.equal((await ab(bert, [{ tabelle: 'eigene_uebung', id: d, daten: gross('D') }])).json.ergebnisse[0].status, 'ok', 'danach ist wieder Platz')
      const lang = gross('B lang', { donts: viel(20, 'ö', 400) })
      assert.equal((await ab(bert, [{ tabelle: 'eigene_uebung', id: b, version_basis: 1, daten: lang }])).json.ergebnisse[0].fehler, 'abgleich.grenze', 'vorhandene Zeile wächst nicht darüber')
    } finally { GRENZEN.tabellen.eigene_uebung.byte = alt }
  })

  await t.test('Seiten des Abgleichs nach Byte: große Zeilen kommen in mehreren Seiten, jede genau einmal', async () => {
    const ids = Array.from({ length: 5 }, () => uuid())
    assert.ok((await ab(carl, ids.map((id, i) => ({ tabelle: 'eigene_uebung', id, daten: gross('E' + i) })))).json.ergebnisse.every(e => e.status === 'ok'))
    const alt = GRENZEN.seiteByte
    GRENZEN.seiteByte = 60_000
    try {
      const r = await ab(carl, [])
      assert.equal(r.json.mehr, true)
      assert.equal(r.json.aenderungen.length, 2, 'zwei Zeilen zu rund 24 KB passen in 60 KB')
      const gesehen = r.json.aenderungen.map(z => z.id)
      let stand = r.json.stand, mehr = r.json.mehr
      for (let i = 0; mehr && i < 10; i++) { const s = await ab(carl, [], stand); gesehen.push(...s.json.aenderungen.map(z => z.id)); stand = s.json.stand; mehr = s.json.mehr }
      assert.deepEqual([...gesehen].sort(), [...ids].sort())
      GRENZEN.seiteByte = 1
      const e = await aenderungenLesen(pool, carl.id, 0)
      assert.deepEqual([e.aenderungen.length, e.mehr], [1, true], 'mindestens eine Zeile je Seite, auch wenn sie allein größer ist')
    } finally { GRENZEN.seiteByte = alt }
  })

  await t.test('Liste der Übungen lädt eigene Übungen ohne ihren Inhalt', async () => {
    const kurz = await sichtbareEigene(pool, carl.id, { kurz: true })
    assert.equal(kurz.length, 5)
    assert.deepEqual(Object.keys(kurz[0].daten).sort(), ['art', 'level', 'seite', 'technik'], 'nur, was Liste und Bewertung brauchen')
    const l = await anfrage(app, 'GET', '/api/v1/katalog/uebungen?status=alle', { cookie: carl.cookie })
    assert.equal(l.status, 200)
    const z = l.json.uebungen.find(x => x.name === 'E0')
    assert.deepEqual([z.technik, z.level, z.eigene], [3, 2, { status: 'privat', mein: true }])
  })

  await t.test('Export: Menge vor dem Lesen geprüft, Zeitraum schon in der Datenbank gefiltert, ein Export zur Zeit', async () => {
    const tage = ['2026-01-15', '2026-03-15', '2026-06-15', '2026-09-15', '2026-12-15']
    await ab(dora, tage.map((tag, i) => ({ tabelle: 'messwert', id: uuid(), daten: { art: 'gewicht', wert: 70 + i, einheit: 'kg', gemessen_am: tag + 'T07:00:00.000Z', notiz: null } })))
    const alt = { ...EXPORT_GRENZEN }
    EXPORT_GRENZEN.zeilen = 3
    try {
      const zuViel = await anfrage(app, 'GET', '/api/v1/export/csv?bereiche=profil', { cookie: dora.cookie })
      assert.deepEqual([zuViel.status, zuViel.json?.fehler], [400, 'export.zu_gross'])
      assert.equal((await anfrage(app, 'GET', '/api/v1/export/pdf?bereiche=profil', { cookie: dora.cookie })).json?.fehler, 'export.zu_gross')
      const r = await app.inject({ method: 'GET', url: '/api/v1/export/csv?bereiche=profil&von=2026-05-01&bis=2026-10-01', headers: { cookie: dora.cookie } })
      assert.equal(r.statusCode, 200, r.body)
      const m = strFromU8(unzipSync(new Uint8Array(r.rawPayload))['messwerte.csv']).trim().split('\r\n').slice(1)
      assert.deepEqual(m.map(z => z.slice(0, 10)), ['15.06.2026', '15.09.2026'])
      assert.equal((await anfrage(app, 'GET', '/api/v1/export/csv?von=2026-02-30', { cookie: dora.cookie })).status, 400, 'kein Kalendertag')
    } finally { Object.assign(EXPORT_GRENZEN, alt) }
    const beide = await Promise.all([1, 2].map(() => app.inject({ method: 'GET', url: '/api/v1/export/csv?bereiche=profil,ziele', headers: { cookie: dora.cookie } })))
    assert.deepEqual(beide.map(r => r.statusCode), [200, 200], 'gleichzeitige Exporte laufen nacheinander')
  })

  await t.test('Admin-Ansicht: je Tabelle die neuesten Zeilen bis zu einer Grenze, die Anzahl nennt alle', async () => {
    const alt = { ...GRENZEN.ansicht }
    GRENZEN.ansicht.zeilen = 2
    try {
      const r = await anfrage(app, 'GET', `/api/v1/benutzer/${dora.id}/daten`, { cookie: admin })
      assert.equal(r.status, 200, r.body)
      assert.deepEqual([r.json.messwert.map(z => z.daten.wert), r.json.anzahl.messwert], [[74, 73], 5])
      GRENZEN.ansicht.zeilen = 500
      GRENZEN.ansicht.byte = 1
      assert.equal((await anfrage(app, 'GET', `/api/v1/benutzer/${carl.id}/daten`, { cookie: admin })).json.eigene_uebung.length, 1, 'mindestens die neueste')
    } finally { Object.assign(GRENZEN.ansicht, alt) }
  })
})
