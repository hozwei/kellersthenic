// Abgleich, Sicherung und Betrieb: Fälle, die bis 0.11.4 schiefgingen.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { unzipSync, strFromU8 } from 'fflate'
import { anmelden, umgebung, adminCookie, anfrage } from './hilfe.js'
import { pool as neuerPool } from '../server/db.js'
import { bauen } from '../server/app.js'
import * as sicherung from '../server/sicherung.js'
import { aufraeumen } from '../server/aufbewahrung.js'
import { benutzerSperre } from '../server/module/abgleich.js'
import { totpZuruecksetzen } from '../server/module/benutzer.js'

const jetzt = (ms = 0) => new Date(Date.now() + ms).toISOString()
const zeile = (tabelle, daten, o = {}) => ({ tabelle, id: o.id || randomUUID(), version_basis: o.v ?? null, daten, geaendert_geraet: o.g || jetzt(), geloescht: false })
const senden = async (app, cookie, seit, aenderungen, bereinigt = 0) => {
  const r = await anfrage(app, 'POST', '/api/v1/abgleich', { cookie, daten: { seit, bereinigt, aenderungen } })
  assert.equal(r.status, 200, r.body)
  return r.json
}
const mess = (wert, o) => zeile('messwert', { art: 'gewicht', wert, einheit: 'kg', gemessen_am: jetzt(), notiz: null }, o)
const EINHEIT = (o = {}) => ({ quelle: 'frei', vorlage_id: null, vorlage_version: null, name: 'Einheit', ort_id: null, begonnen_am: jetzt(-600000), beendet_am: jetzt(), regelversion: null, katalogstand: null, notiz: null, ...o })
const UEBUNG = (einheit_id, i, o = {}) => ({ einheit_id, reihenfolge: i, uebung_quelle: 'frei', uebung_id: null, uebung_version: null, name: 'Übung ' + (i + 1), soll: {}, notiz: null, ...o })
const EIGENE = (o = {}) => ({ name: 'Rudern am Tuch', daten: { art: 'kraft', seite: 'beidseitig', phasen: [], dos: [], donts: [] }, muskeln_primaer: ['latissimus'], muskeln_sekundaer: [], funktionen: [], orte: ['drinnen'], status: 'eingereicht', ...o })
async function katalog() {
  const o = await mkdtemp(join(tmpdir(), 'ks-gp-kat-'))
  await writeFile(join(o, 'Katalog.json'), JSON.stringify([{
    id: 'UEB-000001', name: 'Curl', level: 2, technik: 2, seite: 'Beidseitig', start: 'Start', version: { aufgenommen: '1.0', geaendert: '1.0' },
    muskeln: { primaer: ['bizeps'], sekundaer: [], stabilisierend: [] },
    umgebung: { geraet: 'none', keller: 'Grundsätzlich möglich', garten: 'Grundsätzlich möglich', ort_moeglich: ['drinnen', 'draußen'], bank: null },
    phasen: [{ nr: 1, phase: 'Ab', bewegung: 'runter', tempo: '2 s', atmung: 'Atme ein' }],
    ordnung: { grund_id: 'GRU-001', grunduebung: 'Testgruppe', bereich: 'Ziehen', variante: 'V', liste: 'Auswahl', reihenfolge: 1 } }]))
  await writeFile(join(o, 'Grunduebungen.json'), JSON.stringify({ version: '1.0', stand: '2026-12-20', grunduebungen: [{ id: 'GRU-001', name: 'Testgruppe', bereich: 'Ziehen', varianten: [] }], archiv: [] }))
  await writeFile(join(o, 'Begriffe.json'), JSON.stringify({ muskel: { bizeps: 'Bizeps' }, geraet: { none: { name: 'Ohne Geräte' } } }))
  return o
}
async function person(app, chef, name) {
  const r = await anfrage(app, 'POST', '/api/v1/benutzer', { cookie: chef, daten: { name, anzeigename: name } })
  const c = await anfrage(app, 'POST', '/api/v1/anmeldung', { daten: { name, passwort: r.json.passwort } })
  const p = await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: c.cookie, daten: { alt: r.json.passwort, neu: 'Ganz-Neues-Wort-7' } })
  return { id: r.json.benutzer.id, cookie: p.cookie }
}

test('Nach dem Zurückspielen sehen alle Geräte wieder denselben Stand', async (t) => {
  const u = await umgebung(); let { app, pool } = u
  t.after(async () => { await app.close(); await pool.end(); await u.db.loeschen() })
  let c = await adminCookie(app)
  const geraet = () => ({ zeilen: new Map(), stand: 0, bereinigt: 0, voll: 0 })
  const lauf = async (g, aenderungen = []) => {
    const r = await senden(app, c, g.stand, aenderungen, g.bereinigt)
    if (r.voll) { g.voll++; g.zeilen.clear(); g.stand = 0; g.bereinigt = r.bereinigt; return lauf(g) }
    for (const x of r.aenderungen) x.geloescht ? g.zeilen.delete(x.id) : g.zeilen.set(x.id, x)
    g.stand = r.stand
  }
  const a = geraet(), b = geraet()
  await lauf(a, [mess(80)]); await lauf(b)
  const datei = await sicherung.sichern(u.e, 'hand')
  for (let i = 0; i < 12; i++) await lauf(a, [mess(81 + i)])
  await app.close(); await pool.end()
  await sicherung.wiederherstellen(u.e, join(u.e.sicherung.ordner, datei))
  pool = neuerPool(u.e.db); app = await bauen(u.e, pool, { logger: false }); await app.ready()
  // Sitzungen aus der Sicherung gelten nicht weiter: neu anmelden (zweiten Faktor neu einrichten, der Schlüssel des Tests hängt an der App)
  await totpZuruecksetzen(pool, (await pool.query("SELECT id FROM benutzer WHERE name = 'chef'")).rows[0].id)
  c = await anmelden(app, 'chef', 'Eigenes-Passwort-2')
  const neu = mess(70)
  await lauf(b, [neu]); await lauf(a)
  const server = (await pool.query('SELECT id FROM messwert ORDER BY id')).rows.map(x => x.id)
  assert.ok(a.zeilen.has(neu.id), 'A bekommt den neuen Eintrag von B')
  const nurMesswerte = (g) => [...g.zeilen.values()].filter(x => x.tabelle === 'messwert').map(x => x.id).sort()
  assert.deepEqual(nurMesswerte(a), server); assert.deepEqual(nurMesswerte(b), server)
  const voll = a.voll + b.voll
  await lauf(a); await lauf(b)
  assert.equal(a.voll + b.voll, voll, '„voll“ kommt je Gerät nur einmal')
})

test('Ergänzt der Server im Konflikt eine Beschwerde, verliert die nächste Fassung des alten Formulars sie nicht', async (t) => {
  const u = await umgebung(); t.after(() => u.ende())
  const c = await adminCookie(u.app), id = (await anfrage(u.app, 'GET', '/api/v1/ich', { cookie: c })).json.id
  const P = { geburtsjahr: 1985, groesse_cm: 180, erfahrung: 'etwas', bouldern: true, einschraenkungen: [], beschwerden: [], auflagen: [], notiz: null, messwerte: [], hoehepunkte: {} }
  const profil = async (daten, v, g) => (await senden(u.app, c, 0, [zeile('profil', { ...P, ...daten }, { id, v, g })])).ergebnisse[0]
  await profil({}, null, jetzt(-50000))
  await profil({ beschwerden: ['B-S'] }, 1, jetzt(-40000)) // anderes Gerät
  const r = await profil({ beschwerden: ['B-K'] }, 1, jetzt(-30000))
  assert.equal(r.status, 'konflikt'); assert.deepEqual(r.zeile.daten.beschwerden, ['B-K', 'B-S'])
  // Regel der App (web/src/speicher.js): Gewinnt das Gerät, baut das offene Formular auf der neuen Version auf, sonst auf der alten
  const eigen = r.gewinner ? r.gewinner === 'geraet' : r.zeile.geaendert_geraet === jetzt()
  const n = await profil({ beschwerden: ['B-K'], notiz: 'weiter' }, eigen ? r.zeile.version : 1, jetzt(-20000))
  assert.deepEqual(n.zeile.daten.beschwerden, ['B-K', 'B-S'])
  assert.equal(n.zeile.daten.notiz, 'weiter')
})

test('Bricht die Datenbankverbindung in einer Transaktion ab, läuft der Server weiter', { timeout: 60000 }, async () => {
  const kind = `
    import { umgebung } from ${JSON.stringify(new URL('./hilfe.js', import.meta.url).href)}
    import { transaktion } from ${JSON.stringify(new URL('../server/db.js', import.meta.url).href)}
    const u = await umgebung()
    await transaktion(u.pool, async (c) => {
      const { rows: [{ pid }] } = await c.query('SELECT pg_backend_pid() AS pid')
      await u.pool.query('SELECT pg_terminate_backend($1)', [pid])
      await new Promise(r => setTimeout(r, 300))
      await c.query('SELECT 1')
    }).then(() => console.log('kein Fehler'), () => console.log('Fehler gefangen'))
    console.log('lebt', (await u.pool.query('SELECT 1 AS x')).rows[0].x)
    await u.ende(); process.exit(0)`
  const p = spawn(process.execPath, ['--input-type=module', '-e', kind], { cwd: fileURLToPath(new URL('..', import.meta.url)), env: process.env, stdio: ['ignore', 'pipe', 'pipe'] })
  let aus = ''; p.stdout.on('data', d => { aus += d }); p.stderr.on('data', d => { aus += d })
  const code = await new Promise(ok => p.on('close', ok))
  assert.equal(code, 0, aus.slice(0, 600))
  assert.match(aus, /Fehler gefangen\s+lebt 1/)
})

test('Verbindung: „voll“ kommt nach dem Neuladen nicht wieder', async (t) => {
  const u = await umgebung(); t.after(() => u.ende())
  const { app, pool } = u, c = await adminCookie(app), ich = (await anfrage(app, 'GET', '/api/v1/ich', { cookie: c })).json.id
  const v = await anfrage(app, 'POST', '/api/v1/verbindungen', { cookie: c, daten: { name: 'Ernährung', richtung: 'beide', benutzer: [ich] } })
  await anfrage(app, 'PATCH', '/api/v1/verbindungen/' + v.json.verbindung.id, { cookie: c, daten: { aktiv: true } })
  const lesen = async (q) => { const r = await app.inject({ url: `/api/v1/verbindung/benutzer/${ich}/aenderungen?${q}`, headers: { authorization: 'Bearer ' + v.json.token } }); assert.equal(r.statusCode, 200, r.body); return r.json() }
  await senden(app, c, 0, [mess(80), mess(81)])
  const E = zeile('einheit', EINHEIT()), U = zeile('einheit_uebung', UEBUNG(E.id, 0))
  await senden(app, c, 0, [E, U])
  let stand = (await lesen('seit=0')).stand
  await senden(app, c, 0, [{ ...U, daten: null, geloescht: true, version_basis: 1, geaendert_geraet: jetzt() }])
  await pool.query(`UPDATE einheit_uebung SET geloescht_am = now() - interval '31 days' WHERE id = $1`, [U.id])
  await aufraeumen(pool)
  const erste = await lesen('seit=' + stand)
  assert.equal(erste.voll, true, 'einmal neu laden')
  const neu = await lesen('seit=0&bereinigt=' + erste.bereinigt)
  stand = neu.stand
  const zweite = await lesen('seit=' + stand)
  assert.ok(!zweite.voll, 'danach kein weiteres Neuladen')
  const m = mess(82); await senden(app, c, 0, [m])
  assert.deepEqual((await lesen('seit=' + stand)).aenderungen.map(x => x.id), [m.id])
})

test('Fehlende Dateien sind 404, Seiten der App bleiben 200', async (t) => {
  const u = await umgebung(); t.after(() => u.ende())
  const hol = (url) => u.app.inject({ url })
  for (const p of ['/app.000000000000.js', '/stil.000000000000.css', '/schrift/Manrope.000000000000.woff2', '/3d/Uebungen/latzug.0123456789ab.bew.bin', '/3d/gibt/es/nicht'])
    assert.equal((await hol(p)).statusCode, p.startsWith('/3d/') ? 410 : 404, p)
  for (const p of ['/', '/index.html', '/training']) assert.equal((await hol(p)).statusCode, 200, p)
})

test('Eine Änderung am Gerätebestand verwirft die Katalogübersicht nicht', async (t) => {
  const u = await umgebung({}, { katalog: await katalog() }); t.after(() => u.ende())
  const c = await adminCookie(u.app)
  const o = (await anfrage(u.app, 'POST', '/api/v1/orte', { cookie: c, daten: { name: 'Keller', katalog_ort: 'keller' } })).json.id
  const vorher = await u.app.katalogBestand.liste()
  const g = await anfrage(u.app, 'POST', '/api/v1/geraete', { cookie: c, daten: { ort_id: o, typ: 'kurzhanteln', name: 'Kurzhanteln' } })
  assert.equal(g.status, 201, g.body)
  await anfrage(u.app, 'PATCH', '/api/v1/geraete/' + g.json.id, { cookie: c, daten: { gesperrt: true } })
  assert.equal(await u.app.katalogBestand.liste(), vorher, 'dieselbe Liste, nicht neu gebaut')
})

test('Eingaben, die die Datenbank ablehnt, sind 400 und kein Serverfehler', async (t) => {
  const u = await umgebung(); t.after(() => u.ende())
  const { app } = u, NUL = String.fromCharCode(0), c = await adminCookie(app)
  const e = zeile('eigene_uebung', EIGENE()), v = (await senden(app, c, 0, [e])).ergebnisse[0].zeile.version
  const faelle = [
    ['POST', `/api/v1/eigene/${e.id}/pruefung`, { aktion: 'ablehnen', version: v, begruendung: 'a' + NUL }], ['POST', `/api/v1/eigene/${e.id}/pruefung`, { aktion: 'freigeben', version: v, aenderung: { name: 'a' + NUL } }],
    ['GET', '/api/v1/export/csv?von=0001-01-01'], ['GET', '/api/v1/export/pdf?bis=9999-12-31'], ['POST', '/api/v1/orte', { name: 'K' + NUL }], ['GET', '/api/v1/katalog/uebungen?suche=%00']]
  for (const [m, url, daten] of faelle) { const r = await anfrage(app, m, url, { cookie: c, daten }); assert.equal(r.status, 400, m + ' ' + url + ' ' + JSON.stringify(daten ?? '') + ' → ' + r.status) }
  const r = await anfrage(app, 'POST', '/api/v1/anmeldung', { daten: { name: 'ch' + NUL, passwort: 'x' } })
  assert.equal(r.status, 400, 'Anmeldung ohne Sitzung → ' + r.status)
  assert.equal((await anfrage(app, 'GET', '/api/v1/export/csv?von=2026-12-01&bis=2026-12-22', { cookie: c })).status, 200)
})

test('CSV: Übungen nach Einheit und Reihenfolge, Sätze nach Nummer, auch nach einer Korrektur', async (t) => {
  const u = await umgebung(); t.after(() => u.ende())
  const { app } = u, c = await adminCookie(app)
  const E = zeile('einheit', EINHEIT({ name: 'Heute' })), U = [0, 1, 2].map(i => zeile('einheit_uebung', UEBUNG(E.id, i)))
  const satz = (nr, wiederholungen) => ({ einheit_uebung_id: U[0].id, nr, seite: null, wiederholungen, last_kg: null, dauer_s: null, strecke_m: null, erledigt_am: jetzt(-300000 + nr * 1000) })
  const S = [1, 2].map(n => zeile('satz', satz(n, 10)))
  await senden(app, c, 0, [E, ...U, ...S])
  const G = zeile('einheit', EINHEIT({ name: 'Gestern', begonnen_am: jetzt(-86400000), beendet_am: jetzt(-86000000) }))
  await senden(app, c, 0, [G, zeile('einheit_uebung', UEBUNG(G.id, 0, { name: 'Gestern 1' }))])
  await senden(app, c, 0, [{ ...U[0], daten: { ...U[0].daten, notiz: 'nachgetragen' }, version_basis: 1, geaendert_geraet: jetzt() }, { ...S[0], daten: satz(1, 12), version_basis: 1, geaendert_geraet: jetzt() }])
  const r = await app.inject({ url: '/api/v1/export/csv?bereiche=training', headers: { cookie: c } })
  const z = unzipSync(new Uint8Array(r.rawPayload)), spalte = (n, i) => strFromU8(z[n]).trim().split('\r\n').slice(1).map(x => x.split(';')[i])
  assert.deepEqual(spalte('uebungen.csv', 4), ['Gestern 1', 'Übung 1', 'Übung 2', 'Übung 3'])
  assert.deepEqual(spalte('saetze.csv', 2), ['1', '2'])
})

test('Die Aufbewahrung wartet auf einen laufenden Abgleich', async (t) => {
  const u = await umgebung(); t.after(() => u.ende())
  const { pool, app } = u, c = await adminCookie(app), ich = (await anfrage(app, 'GET', '/api/v1/ich', { cookie: c })).json.id
  const V = randomUUID()
  await pool.query(`INSERT INTO vorlage (id, benutzer_id, name, art, bloecke, geloescht_am) VALUES ($1, $2, 'Alt', 'einheit', '[]', now() - interval '40 days')`, [V, ich])
  const s = await pool.connect()
  try {
    await s.query('BEGIN'); await benutzerSperre(s, ich)
    let fertig = false
    const a = aufraeumen(pool).then(() => { fertig = true })
    await new Promise(r => setTimeout(r, 700))
    const waehrend = fertig
    await s.query('COMMIT'); await a
    assert.equal(waehrend, false, 'erst nach dem Abgleich fertig')
  } finally { s.release() }
})

test('Konto löschen: freigegebene Übungen bleiben für die anderen', async (t) => {
  const u = await umgebung(); t.after(() => u.ende())
  const { app, pool } = u, chef = await adminCookie(app), chefId = (await anfrage(app, 'GET', '/api/v1/ich', { cookie: chef })).json.id
  const x = await person(app, chef, 'xaver'), y = await person(app, chef, 'yvonne')
  const e = zeile('eigene_uebung', EIGENE()), privat = zeile('eigene_uebung', EIGENE({ name: 'Nur für mich', status: 'privat' }))
  const r = await senden(app, x.cookie, 0, [e, privat])
  assert.equal((await anfrage(app, 'POST', `/api/v1/eigene/${e.id}/pruefung`, { cookie: chef, daten: { aktion: 'freigeben', version: r.ergebnisse[0].zeile.version } })).status, 200)
  assert.equal((await anfrage(app, 'GET', '/api/v1/eigene/' + e.id, { cookie: y.cookie })).status, 200)
  assert.equal((await anfrage(app, 'DELETE', '/api/v1/benutzer/' + x.id, { cookie: chef })).status, 204)
  assert.equal((await anfrage(app, 'GET', '/api/v1/eigene/' + e.id, { cookie: y.cookie })).status, 200, 'bleibt sichtbar')
  assert.deepEqual((await pool.query('SELECT id, benutzer_id FROM eigene_uebung')).rows, [{ id: e.id, benutzer_id: chefId }], 'liegt jetzt beim Admin, private sind weg')
})

