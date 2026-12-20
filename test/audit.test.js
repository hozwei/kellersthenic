// Behebungen aus dem Sicherheitsaudit (ASVS 5.0 Stufe 2, Etappe 7): Herkunft, Cache, Sperre mit Gerätekennung,
// Passwortregeln, Einmalpasswort, Sitzungen, Reverse Proxy.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { umgebung, anfrage, anmelden, adminCookie, frischeDb, einstellungen } from './hilfe.js'
import { adressSchluessel } from '../server/anmeldeschutz.js'
import { regelVerletzt, veraltet } from '../server/passwort.js'
import { gruppen } from '../server/module/oidc.js'
import { pool as neuerPool } from '../server/db.js'
import { migrieren } from '../server/migration.js'
import { sicherstellen } from '../server/erster-admin.js'

const anmeldung = (app, name, passwort, cookie) => anfrage(app, 'POST', '/api/v1/anmeldung', { daten: { name, passwort }, cookie })
const geraetVon = (r) => [].concat(r.headers['set-cookie'] || []).map(s => s.split(';')[0]).find(s => /^ksg=./.test(s))

test('Herkunft auch bei kodiertem Pfad, no-store, Regeln, Hilfen', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const admin = await adminCookie(u.app)
  // M1: /%61pi/… trifft dieselbe Route und wird trotzdem auf die Herkunft geprüft
  for (const pfad of ['/%61pi/v1/abmeldung', '/api/v1/abmeldung']) {
    const r = await anfrage(u.app, 'POST', pfad, { cookie: admin, origin: 'https://boese.example' })
    assert.equal(r.status, 403, pfad)
  }
  assert.equal((await anfrage(u.app, 'GET', '/api/v1/ich', { cookie: admin })).status, 200, 'Sitzung gilt noch')
  // M13: persönliche Antworten nicht speichern
  assert.equal((await anfrage(u.app, 'GET', '/api/v1/ich', { cookie: admin })).headers['cache-control'], 'no-store')
  // M5, N5: häufige Passwörter (10.000) und Kontextwörter
  assert.equal(regelVerletzt('basketball'), 'passwort.zu_haeufig')
  assert.equal(regelVerletzt('Q1W2E3R4T5'), 'passwort.zu_haeufig')
  assert.equal(regelVerletzt('mein-Kellersthenic-2026'), 'passwort.kontext')
  assert.equal(regelVerletzt('Anna-mag-Klettern', ['anna', 'Anna Beispiel']), 'passwort.kontext')
  assert.equal(regelVerletzt('Wolken-ueber-dem-See', ['anna']), null)
  const r = await anfrage(u.app, 'POST', '/api/v1/ich/passwort', { cookie: admin, daten: { alt: 'Eigenes-Passwort-2', neu: 'Der-chef-trainiert' } })
  assert.equal(r.json.fehler, 'passwort.kontext')
  // N23: alte Parameter erkennen
  assert.equal(veraltet('scrypt$16384$8$1$AAAA$' + Buffer.alloc(64).toString('base64')), true)
  // M2: IPv6 je /64
  assert.equal(adressSchluessel('2001:db8:1:2:aaaa::1'), '2001:db8:1:2::/64')
  assert.equal(adressSchluessel('2001:db8:1:2:bbbb:cccc:dddd:eeee'), '2001:db8:1:2::/64')
  assert.equal(adressSchluessel('::ffff:192.0.2.7'), '192.0.2.7')
  assert.equal(adressSchluessel('192.0.2.7'), '192.0.2.7')
  // N12: Gruppen nur an Kommas geteilt
  assert.deepEqual(gruppen({ g: 'Gäste sport' }, 'g'), ['Gäste sport'])
  assert.deepEqual(gruppen({ g: 'a, b' }, 'g'), ['a', 'b'])
})

test('Sperre: nacheinander je Name, Gerätekennung gegen böswillige Sperre, Passwortwechsel zählt', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const { app, pool } = u
  // erfolgreiche Anmeldung setzt die Gerätekennung
  const ok = await anmeldung(app, 'chef', 'Start-Passwort-1')
  const geraet = geraetVon(ok)
  assert.ok(geraet, 'Gerätekennung gesetzt')
  const admin = (await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: ok.cookie, daten: { alt: 'Start-Passwort-1', neu: 'Eigenes-Passwort-2' } })).cookie

  // M2: 8 gleichzeitige Fehlversuche: genau 5 werden geprüft und gezählt, der Rest ist gesperrt
  const parallel = await Promise.all(Array.from({ length: 8 }, (_, i) => anmeldung(app, 'chef', 'falsch-' + i)))
  assert.deepEqual(parallel.map(r => r.status).sort(), [401, 401, 401, 401, 401, 429, 429, 429])
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM anmeldeversuch WHERE name = 'chef'`)).rows[0].n, 5)
  // M3: ohne Kennung gesperrt, auch mit richtigem Passwort; mit Kennung desselben Kontos weiter möglich
  assert.equal((await anmeldung(app, 'chef', 'Eigenes-Passwort-2')).status, 429)
  const mit = await anmeldung(app, 'chef', 'Eigenes-Passwort-2', geraet)
  assert.equal(mit.status, 200, 'bekanntes Gerät meldet sich trotz Sperre an')
  assert.equal(geraetVon(mit), undefined, 'gültige Kennung bleibt')
  // fremde oder falsche Kennung hilft nicht
  await pool.query(`DELETE FROM anmeldeversuch`)
  for (let i = 0; i < 5; i++) await anmeldung(app, 'chef', 'falsch-' + i, 'ksg=' + 'A'.repeat(43))
  assert.equal((await anmeldung(app, 'chef', 'Eigenes-Passwort-2', 'ksg=' + 'A'.repeat(43))).status, 429)
})

// eigene Umgebung: die Ratenbegrenzung (20 Anmeldungen je Minute und Adresse) gilt je App
test('Sperre nur der Kennung, Passwortwechsel zählt', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const { app, pool } = u
  const ok = await anmeldung(app, 'chef', 'Start-Passwort-1')
  const geraet = geraetVon(ok)
  const admin = (await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: ok.cookie, daten: { alt: 'Start-Passwort-1', neu: 'Eigenes-Passwort-2' } })).cookie
  // Fehlversuche mit Kennung sperren nur diese Kennung
  for (let i = 0; i < 5; i++) await anmeldung(app, 'chef', 'falsch-' + i, geraet)
  assert.equal((await anmeldung(app, 'chef', 'Eigenes-Passwort-2', geraet)).status, 429)
  assert.equal((await anmeldung(app, 'chef', 'Eigenes-Passwort-2')).status, 200, 'Name ohne Kennung nicht gesperrt')
  // M8: falsches altes Passwort beim Wechsel zählt
  await pool.query(`DELETE FROM anmeldeversuch`)
  for (let i = 0; i < 5; i++) assert.equal((await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: admin, daten: { alt: 'falsch-' + i, neu: 'Neues-Kennwort-77' } })).json.fehler, 'passwort.alt_falsch')
  assert.equal((await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: admin, daten: { alt: 'Eigenes-Passwort-2', neu: 'Neues-Kennwort-77' } })).status, 429)
})

test('Einmalpasswort läuft ab, neuer Hash, alte Sitzung endet, eigene Sitzungen, Admin meldet ab', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const { app, pool } = u
  const admin = await adminCookie(app)
  const neu = await anfrage(app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name: 'bert', anzeigename: 'Bert' } })
  const { rows: [b] } = await pool.query(`SELECT einmal_bis > now() + interval '71 hours' AND einmal_bis < now() + interval '73 hours' AS ok FROM benutzer WHERE name = 'bert'`)
  assert.equal(b.ok, true, 'Einmalpasswort gilt 72 Stunden')
  // N2: abgelaufen
  await pool.query(`UPDATE benutzer SET einmal_bis = now() - interval '1 minute' WHERE name = 'bert'`)
  assert.equal((await anmeldung(app, 'bert', neu.json.passwort)).json.fehler, 'anmeldung.einmal_abgelaufen')
  await pool.query(`UPDATE benutzer SET einmal_bis = now() + interval '1 hour' WHERE name = 'bert'`)
  let bert = await anmelden(app, 'bert', neu.json.passwort)
  bert = (await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: bert, daten: { alt: neu.json.passwort, neu: 'Sonne-und-Regen-9' } })).cookie
  assert.equal((await pool.query(`SELECT einmal_bis FROM benutzer WHERE name = 'bert'`)).rows[0].einmal_bis, null)

  // N23: Hash mit alten Parametern wird bei der Anmeldung ersetzt
  const { scryptSync, randomBytes } = await import('node:crypto')
  const salz = randomBytes(16)
  await pool.query(`UPDATE benutzer SET passwort_hash = $1 WHERE name = 'bert'`, [`scrypt$16384$8$1$${salz.toString('base64')}$${scryptSync('Sonne-und-Regen-9', salz, 64, { N: 16384 }).toString('base64')}`])
  const b1 = await anmelden(app, 'bert', 'Sonne-und-Regen-9')
  assert.match((await pool.query(`SELECT passwort_hash FROM benutzer WHERE name = 'bert'`)).rows[0].passwort_hash, /^scrypt\$131072\$8\$1\$/)

  // N3: neue Anmeldung im selben Browser beendet die alte Sitzung
  const b2 = (await anmeldung(app, 'bert', 'Sonne-und-Regen-9', b1)).cookie
  assert.equal((await anfrage(app, 'GET', '/api/v1/ich', { cookie: b1 })).status, 401)
  // M7: eigene Sitzungen ansehen und beenden
  const b3 = await anmelden(app, 'bert', 'Sonne-und-Regen-9')
  const liste = (await anfrage(app, 'GET', '/api/v1/ich/sitzungen', { cookie: b2 })).json
  assert.equal(liste.length, 3, 'bert (Passwortwechsel), b2, b3')
  assert.equal(liste.filter(s => s.aktuell).length, 1)
  assert.match(liste[0].id, /^[0-9a-f]{16}$/)
  const fremd = liste.find(s => !s.aktuell)
  assert.equal((await anfrage(app, 'DELETE', '/api/v1/ich/sitzungen/' + fremd.id, { cookie: admin })).status, 404, 'fremde Sitzungen nicht')
  assert.equal((await anfrage(app, 'DELETE', '/api/v1/ich/sitzungen/' + fremd.id, { cookie: b2 })).status, 204)
  assert.equal((await anfrage(app, 'POST', '/api/v1/ich/sitzungen/andere-beenden', { cookie: b2 })).status, 200)
  assert.equal((await anfrage(app, 'GET', '/api/v1/ich/sitzungen', { cookie: b2 })).json.length, 1)
  assert.equal((await anfrage(app, 'GET', '/api/v1/ich', { cookie: b3 })).status, 401)
  // N10: Admin meldet einen Benutzer überall ab
  const { rows: [{ id }] } = await pool.query(`SELECT id FROM benutzer WHERE name = 'bert'`)
  assert.equal((await anfrage(app, 'POST', `/api/v1/benutzer/${id}/abmelden`, { cookie: b2 })).status, 403)
  assert.equal((await anfrage(app, 'POST', `/api/v1/benutzer/${id}/abmelden`, { cookie: admin })).status, 200)
  assert.equal((await anfrage(app, 'GET', '/api/v1/ich', { cookie: b2 })).status, 401)
  assert.equal((await anfrage(app, 'GET', '/api/v1/ich', { cookie: admin })).status, 200)
  // M12: Anmeldungen stehen im Protokoll
  const { rows: p } = await pool.query(`SELECT aktion, count(*)::int AS n FROM protokoll WHERE ziel = $1 GROUP BY aktion`, [id])
  const aktionen = Object.fromEntries(p.map(z => [z.aktion, z.n]))
  assert.ok(aktionen['anmeldung.erfolg'] >= 4 && aktionen['benutzer.abgemeldet'] === 1, JSON.stringify(aktionen))
})

test('Reverse Proxy: mit KS_PROXY nur Anfragen vom Proxy und von 127.0.0.1', async (t) => {
  const u = await umgebung({ KS_PROXY: '10.0.0.1, 2001:db8::/64' })
  t.after(() => u.ende())
  const von = (remoteAddress) => u.app.inject({ method: 'GET', url: '/api/v1/gesundheit', remoteAddress })
  assert.equal((await von('10.0.0.1')).statusCode, 200)
  assert.equal((await von('2001:db8::5')).statusCode, 200)
  assert.equal((await von('127.0.0.1')).statusCode, 200)
  const r = await von('10.0.0.2')
  assert.equal(r.statusCode, 403)
  assert.equal(r.json().fehler, 'fehler.nur_proxy')
})

test('Erster Admin: kein Standardname', async (t) => {
  const db = await frischeDb()
  const e = await einstellungen(db.name, { KS_ADMIN_NAME: 'admin' })
  const pool = neuerPool(e.db)
  t.after(async () => { await pool.end(); await db.loeschen() })
  await migrieren(pool)
  await assert.rejects(sicherstellen(pool, e, () => {}), /Standardname/)
})

test('Aufbewahrung: Grabsteine nach 30 Tagen weg, älterer Stand lädt neu; Grenze je Person; seit begrenzt', async (t) => {
  const { aufraeumen } = await import('../server/aufbewahrung.js')
  const { GRENZEN } = await import('../server/module/abgleich.js')
  const { randomUUID } = await import('node:crypto')
  const u = await umgebung()
  t.after(() => u.ende())
  const { app, pool } = u
  const admin = await adminCookie(app)
  const { rows: [{ id: ich }] } = await pool.query(`SELECT id FROM benutzer WHERE name = 'chef'`)
  const jetzt = new Date().toISOString()
  const mess = (id, wert) => ({ tabelle: 'messwert', id, daten: { art: 'gewicht', wert, einheit: 'kg', gemessen_am: jetzt, notiz: null } })
  const abgleich = (seit, aenderungen, bereinigt) => anfrage(app, 'POST', '/api/v1/abgleich', { cookie: admin, daten: { seit, benutzer_id: ich, aenderungen, ...(bereinigt ? { bereinigt } : {}) } })
  const a = randomUUID(), b = randomUUID()
  await abgleich(0, [mess(a, 70), mess(b, 71)])
  await abgleich(0, [{ tabelle: 'messwert', id: a, geloescht: true }])
  // Grabstein jünger als 30 Tage bleibt
  assert.equal((await aufraeumen(pool)).grabsteine, 0)
  await pool.query(`UPDATE messwert SET geloescht_am = now() - interval '31 days' WHERE id = $1`, [a])
  assert.equal((await aufraeumen(pool)).grabsteine, 1)
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM messwert WHERE id = $1', [a])).rows[0].n, 0, 'Inhalt entfernt')
  // Stand vor dem entfernten Grabstein: alles neu laden; ab 0 (mit „bereinigt“) normal weiter, auch beim Blättern
  const alt = (await abgleich(1, [])).json
  assert.equal(alt.voll, true)
  assert.ok(alt.bereinigt > 1)
  const neu = (await abgleich(0, [], alt.bereinigt)).json
  assert.deepEqual(neu.aenderungen.map(z => z.id), [b], 'ab 0 nur noch die vorhandene Zeile')
  assert.equal((await abgleich(1, [], alt.bereinigt)).json.voll, undefined, 'mit bereinigt kein erneutes voll')
  assert.equal((await abgleich(neu.stand + 1000, [])).json.voll, undefined, 'neuerer Stand: normal')
  // N29: zu großes seit ist ein Eingabefehler, kein 500
  assert.equal((await abgleich(2 ** 63, [])).status, 400)
  // M14: Grenze je Person und Tabelle
  const grenze = GRENZEN.zeilen
  GRENZEN.zeilen = 1
  t.after(() => { GRENZEN.zeilen = grenze })
  const r = (await abgleich(0, [mess(randomUUID(), 72), mess(b, 73)])).json
  assert.deepEqual(r.ergebnisse.map(e => e.fehler || e.status), ['abgleich.grenze', r.ergebnisse[1].status])
  assert.notEqual(r.ergebnisse[1].status, 'abgelehnt', 'vorhandene Zeile darf sich weiter ändern')
})
