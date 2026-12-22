// Lastschutz und Grenzen (Sicherheitsprüfung 22.12.2026): eine Person kann die anderen nicht ausbremsen, große Antworten sind begrenzt, ungültige Eingaben sind 400.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import pg from 'pg'
import { umgebung, anfrage, anmelden, adminCookie } from './hilfe.js'
import { pdfBauen } from '../server/module/export.js'
import { messReihen } from '../gemeinsam/auswertung.js'

const schlaf = (ms) => new Promise(r => setTimeout(r, ms))
const hoechstens = (p, ms) => Promise.race([p, schlaf(ms).then(() => null)])
const uuid = () => crypto.randomUUID()
let u, admin, nr = 0
const api = (methode, pfad, cookie, daten) => anfrage(u.app, methode, '/api/v1' + pfad, { cookie, daten })
async function person() {
  const name = 'person' + (++nr)
  const r = await api('POST', '/benutzer', admin, { name, anzeigename: 'P ' + nr, rolle: 'benutzer', passwort: 'Zufall-Kiste-77' })
  assert.equal(r.status, 201, r.body)
  const c = await anmelden(u.app, name, 'Zufall-Kiste-77')
  const w = await api('POST', '/ich/passwort', c, { alt: 'Zufall-Kiste-77', neu: 'Tasse-Gleis-4711' })
  assert.equal(w.status, 200, w.body)
  return { id: r.json.benutzer.id, cookie: w.cookie, name }
}
/** Eigene Verbindung (außerhalb des Pools der App). */
async function neben(fn) {
  const c = new pg.Client(u.e.db); await c.connect()
  try { return await fn(c) } finally { await c.end() }
}
before(async () => { u = await umgebung(); admin = await adminCookie(u.app) })
after(async () => { await u?.ende() })

test('viele Anfragen einer Person belegen den Datenbank-Pool nicht', async () => {
  const a = await person(), b = await person()
  await neben(async (c) => {
    await c.query(`SELECT pg_advisory_lock(hashtextextended('abgleich:' || $1::text, 0))`, [a.id])
    const laeufe = Array.from({ length: 12 }, () => api('POST', '/abgleich', a.cookie, { seit: 0, aenderungen: [] }))
    await schlaf(300)
    const andere = await hoechstens(api('GET', '/ich', b.cookie), 2000)
    await c.query('SELECT pg_advisory_unlock_all()')
    const status = (await Promise.all(laeufe)).map(r => r.status)
    assert.equal(andere?.status, 200, 'eine andere Person bekommt keine Antwort, solange A wartet')
    assert.ok(status.includes(200) && status.every(s => s === 200 || s === 429), String(status))
  })
  assert.equal((await api('POST', '/abgleich', a.cookie, { seit: 0, aenderungen: [] })).status, 200, 'danach geht es weiter')
})

test('Löschen und Wiederherstellen einer großen Einheit braucht wenige Abfragen', async () => {
  const a = await person()
  const e = uuid(), jetzt = () => new Date().toISOString()
  await neben(async (c) => {
    await c.query(`INSERT INTO einheit (id, benutzer_id, quelle, begonnen_am) VALUES ($1, $2, 'frei', now())`, [e, a.id])
    await c.query(`INSERT INTO einheit_uebung (id, benutzer_id, einheit_id, reihenfolge, uebung_quelle, name, soll) SELECT gen_random_uuid(), $2, $1, i, 'frei', 'x', '{}' FROM generate_series(1, 300) i`, [e, a.id])
    await c.query(`INSERT INTO satz (id, benutzer_id, einheit_uebung_id, nr) SELECT gen_random_uuid(), benutzer_id, id, 1 FROM einheit_uebung WHERE einheit_id = $1`, [e])
  })
  let n = 0
  const alt = pg.Client.prototype.query
  pg.Client.prototype.query = function (...x) { n++; return alt.apply(this, x) }
  try {
    const daten = { quelle: 'frei', vorlage_id: null, vorlage_version: null, name: null, ort_id: null, begonnen_am: jetzt(), beendet_am: null, regelversion: null, katalogstand: null, notiz: null }
    const r = await api('POST', '/abgleich', a.cookie, { seit: 1e9, aenderungen: [{ tabelle: 'einheit', id: e, version_basis: 1, geaendert_geraet: jetzt(), geloescht: true }] })
    assert.equal(r.json.ergebnisse[0].status, 'ok', r.body.slice(0, 300))
    const loeschen = n; n = 0
    const w = await api('POST', '/abgleich', a.cookie, { seit: 1e9, aenderungen: [{ tabelle: 'einheit', id: e, version_basis: 2, geaendert_geraet: jetzt(), geloescht: false, daten }] })
    assert.equal(w.json.ergebnisse[0].status, 'ok', w.body.slice(0, 300))
    assert.ok(loeschen < 60 && n < 60, `Löschen ${loeschen}, Wiederherstellen ${n} Abfragen`)
  } finally { pg.Client.prototype.query = alt }
  const { rows: [z] } = await u.pool.query(`SELECT count(*) FILTER (WHERE geloescht_am IS NULL)::int AS da FROM satz s WHERE s.benutzer_id = $1`, [a.id])
  assert.equal(z.da, 300, 'alle Sätze sind wieder da')
})

test('höchstens sechs große Antworten je Person zugleich (/offline)', async () => {
  const a = await person()
  await neben(async (c) => {
    await c.query('BEGIN'); await c.query('LOCK TABLE eigene_uebung IN ACCESS EXCLUSIVE MODE')
    const fertig = []
    const laeufe = Array.from({ length: 8 }, () => api('GET', '/offline', a.cookie).then(r => { fertig.push(r.status); return r }))
    await schlaf(500)
    const vorher = [...fertig]
    await c.query('ROLLBACK')
    const alle = (await Promise.all(laeufe)).map(r => r.status).sort()
    assert.deepEqual(vorher, [429, 429], 'die siebte und achte Anfrage werden sofort abgewiesen')
    assert.deepEqual(alle, [200, 200, 200, 200, 200, 200, 429, 429])
  })
  await schlaf(20)
  assert.equal((await api('GET', '/offline', a.cookie)).status, 200, 'danach wieder frei')
})

test('wer die Antwort nicht liest, bekommt keine weiteren (echte Verbindung)', async () => {
  const a = await person()
  // Antwort größer als die Puffer des Kernels (rund 6 MB): direkt eingetragen, über den Abgleich sind 4 MB je Person möglich
  await u.pool.query(`INSERT INTO eigene_uebung (id, benutzer_id, name, daten, muskeln_primaer, muskeln_sekundaer, funktionen, orte, status)
    SELECT gen_random_uuid(), $1, 'Ü' || i, jsonb_build_object('art', 'kraft', 'text', repeat('x', 55000)), '{}', '{}', '{}', '{}', 'privat' FROM generate_series(1, 220) i`, [a.id])
  const adresse = await u.app.listen({ port: 0, host: '127.0.0.1' })
  const hole = () => new Promise((ok, f) => {
    const req = http.get(adresse + '/api/v1/offline', { agent: false, headers: { cookie: a.cookie } }, res => { res.on('error', () => {}); ok({ status: res.statusCode, zu: () => req.destroy(), res }) })
    req.on('error', f)
  })
  const offen = []
  for (let i = 0; i < 8; i++) offen.push(await hole())
  const status = offen.map(x => x.status)
  for (const x of offen) x.zu()
  assert.deepEqual(status, [200, 200, 200, 200, 200, 200, 429, 429])
  await schlaf(200)
  const r = await hole(); r.zu()
  assert.equal(r.status, 200, 'nach dem Trennen wieder frei')
})

test('Liste der Konflikte höchstens rund 1 MB, der Rest nach „gesehen“', async () => {
  const a = await person()
  await u.pool.query(`INSERT INTO abgleich_konflikt (benutzer_id, tabelle, zeile_id, gewinner, unterlegen, unterlegen_geloescht)
    SELECT $1, 'entscheidung', gen_random_uuid(), 'server', jsonb_build_object('t', repeat('x', 60000)), false FROM generate_series(1, 100)`, [a.id])
  const gesehen = new Set()
  for (let runde = 0; runde < 30; runde++) {
    const r = await api('GET', '/ich/konflikte', a.cookie)
    assert.equal(r.status, 200)
    if (!r.json.length) break
    assert.ok(r.body.length < 1.3e6, `Antwort ${(r.body.length / 1e6).toFixed(1)} MB`)
    for (const k of r.json) { assert.ok(!gesehen.has(k.id)); gesehen.add(k.id) }
    assert.equal((await api('POST', '/ich/konflikte/gesehen', a.cookie, { ids: r.json.map(k => k.id) })).status, 200)
  }
  assert.equal(gesehen.size, 100, 'alle kommen nacheinander')
  const adm = await api('GET', `/benutzer/${a.id}/daten`, admin)
  assert.ok(adm.json.konflikte.length >= 1 && JSON.stringify(adm.json.konflikte).length < 1.3e6, 'auch in der Ansicht der Admins')
})

/** Längste Pause des Event-Loops während fn, dazu die Dauer: Das Verhältnis hängt nicht von der Last des Rechners ab. */
async function pausen(fn) {
  let letzte = performance.now(), laengste = 0
  const uhr = setInterval(() => { const n = performance.now(); laengste = Math.max(laengste, n - letzte); letzte = n }, 2)
  await schlaf(50); laengste = 0; letzte = performance.now()
  const t0 = letzte
  await fn()
  const dauer = performance.now() - t0
  laengste = Math.max(laengste, performance.now() - letzte); clearInterval(uhr)
  return { laengste, dauer, anteil: laengste / dauer }
}
const LEER = () => Object.fromEntries(['profil', 'messwert', 'eigene_uebung', 'ziel', 'vorlage', 'einheit', 'einheit_uebung', 'satz', 'rueckmeldung', 'geraeteauswahl', 'sporttag', 'test_ergebnis', 'coach_zustand', 'entscheidung'].map(t => [t, []]))
const ID = (i) => '00000000-0000-7000-8000-' + String(i).padStart(12, '0')

test('die Zeit für ein PDF wächst nicht quadratisch mit den Übungen einer Einheit', async () => {
  const dauer = async (n) => {
    const z = LEER()
    z.einheit.push({ id: ID(1), daten: { quelle: 'frei', name: null, ort_id: null, begonnen_am: '2026-01-01T10:00:00.000Z', beendet_am: null, notiz: null } })
    for (let i = 0; i < n; i++) z.einheit_uebung.push({ id: ID(1e6 + i), daten: { einheit_id: ID(1), reihenfolge: 0, uebung_quelle: 'frei', uebung_id: null, uebung_version: null, name: 'x', soll: {}, notiz: null, heute: {} } })
    const t = performance.now()
    await pdfBauen(z, { name: 'Test', von: null, bis: null, zone: 'Europe/Berlin', koerperdaten: false })
    return performance.now() - t
  }
  await dauer(10)
  const klein = await dauer(9_000), gross = await dauer(45_000)
  assert.ok(gross < 2500 || gross < 12 * klein, `9.000: ${Math.round(klein)} ms, 45.000: ${Math.round(gross)} ms`)
})

test('lange Tabellen geben den Event-Loop frei', async () => {
  const z = LEER()
  for (let i = 0; i < 15_000; i++) z.einheit.push({ id: ID(i), daten: { quelle: 'frei', name: 'Training ' + i, ort_id: null, begonnen_am: new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString(), beendet_am: null, notiz: null } })
  const p = await pausen(() => pdfBauen(z, { name: 'Test', von: null, bis: null, zone: 'Europe/Berlin', koerperdaten: false }))
  assert.ok(p.anteil < 0.5, `längste Pause ${Math.round(p.laengste)} von ${Math.round(p.dauer)} ms`)
})

test('urn:uuid und Schaltsekunde führen nicht zu 500', async () => {
  const a = await person()
  const urn = 'urn:uuid:' + uuid()
  assert.equal((await api('GET', '/eigene/' + urn, a.cookie)).status, 400)
  assert.equal((await api('PATCH', '/benutzer/' + urn, admin, { aktiv: false })).status, 400)
  assert.equal((await api('POST', '/ich/konflikte/gesehen', a.cookie, { ids: [urn] })).status, 400)
  // gleichzeitige Änderung einer freigegebenen eigenen Übung mit 23:59:60Z (Schema date-time lässt sie zu)
  const e = uuid(), m = uuid()
  await u.pool.query(`INSERT INTO eigene_uebung (id, benutzer_id, name, daten, status, geprueft_am) VALUES ($1, $2, 'Zug', '{"art":"kraft","sprache":"de"}', 'freigegeben', now())`, [e, a.id])
  const k = await api('POST', '/abgleich', a.cookie, { seit: 0, aenderungen: [
    { tabelle: 'eigene_uebung', id: e, version_basis: 1, geaendert_geraet: '2026-12-31T23:59:60Z',
      daten: { name: 'Neu', daten: { art: 'kraft' }, muskeln_primaer: [], muskeln_sekundaer: [], funktionen: [], orte: [], status: 'privat' } },
    { tabelle: 'messwert', id: m, version_basis: null, geaendert_geraet: new Date().toISOString(), daten: { art: 'gewicht', wert: 70, einheit: 'kg', gemessen_am: new Date().toISOString(), notiz: null } }] })
  assert.equal(k.status, 200, k.body.slice(0, 200))
  assert.deepEqual([k.json.ergebnisse[0].fehler, k.json.ergebnisse[1].status], ['abgleich.freigegeben', 'ok'], 'der andere Eintrag kommt an')
})

test('nach dem Löschen einer Person steht ihr Name nicht mehr im Protokoll', async () => {
  const a = await person()
  assert.equal((await api('DELETE', '/benutzer/' + a.id, admin)).status, 204)
  const { rows: [p] } = await u.pool.query(`SELECT ziel, angaben FROM protokoll WHERE aktion = 'benutzer.geloescht' ORDER BY id DESC LIMIT 1`)
  assert.equal(p.ziel, a.id)
  const { rows: [n] } = await u.pool.query(`SELECT count(*)::int AS n FROM protokoll WHERE angaben::text LIKE '%' || $1 || '%'`, [a.name])
  assert.equal(n.n, 0)
})

test('Messreihen lesen jeden Messwert wenige Male, nicht einmal je Messstelle', async () => {
  let gelesen = 0
  const messwert = Array.from({ length: 3000 }, (_, i) => {
    const d = { art: 'umfang', stelle: 'Stelle ' + i, seite: null, einheit: 'cm', wert: 80, notiz: null, bedingung: null, ausgeblendet: false, gemessen_am: new Date(Date.UTC(2026, 0, 1) + i * 60000).toISOString() }
    return { id: String(i), get daten() { gelesen++; return d } }
  })
  assert.equal(messReihen({ messwert }, {}).length, 3000)
  assert.ok(gelesen < 3000 * 40, `${gelesen} Zugriffe für 3.000 Messwerte`)
  const z = LEER(); z.messwert = messwert; z.profil.push({ id: ID(1), daten: { messwerte: ['umfang'], hoehepunkte: {} } })
  const p = await pausen(() => pdfBauen(z, { name: 'Test', von: null, bis: null, zone: 'Europe/Berlin', koerperdaten: true }))
  assert.ok(p.anteil < 0.5, `längste Pause ${Math.round(p.laengste)} von ${Math.round(p.dauer)} ms`)
})

test('Antwort des Abgleichs je Person begrenzt, auch wenn sie große Zeilen zurückschickt', async () => {
  const a = await person()
  const ids = Array.from({ length: 200 }, uuid), zeit = new Date().toISOString(), text = 'x'.repeat(1000)
  assert.ok(ids.length)
  // höchstens sechs Abgleiche einer Person zugleich im Prozess (laufend, wartend oder noch nicht gelesen)
  await neben(async (c) => {
    await c.query(`SELECT pg_advisory_lock(hashtextextended('abgleich:' || $1::text, 0))`, [a.id])
    const laeufe = Array.from({ length: 9 }, () => api('POST', '/abgleich', a.cookie, { seit: 0, aenderungen: [{ tabelle: 'messwert', id: uuid(), version_basis: null, geaendert_geraet: zeit, daten: { art: 'gewicht', wert: 80, einheit: 'kg', gemessen_am: zeit, notiz: text.slice(0, 400) } }] }))
    await schlaf(400)
    await c.query('SELECT pg_advisory_unlock_all()')
    const status = (await Promise.all(laeufe)).map(r => r.status).sort()
    assert.deepEqual(status, [200, 200, 200, 200, 200, 200, 429, 429, 429])
  })
})
