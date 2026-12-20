// Verbindungen (Etappe 6, A8): Verwaltung durch Admins, Token nur einmal, ab Werk aus, Rechte je Richtung und Person,
// Lesen und Schreiben über Änderungsnummern, Herkunft verbindung:<id>, Konflikte wie im Abgleich, Protokoll, Ratenbegrenzung.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { umgebung, anfrage, anmelden, adminCookie } from './hilfe.js'
import { benutzerSperre } from '../server/module/abgleich.js'

const uuid = () => crypto.randomUUID()
const bearer = (token) => ({ authorization: 'Bearer ' + token })
/** Anfrage der anderen App: ohne Origin, ohne Cookie. */
const von = (app, methode, url, token, daten) => anfrage(app, methode, url, { origin: null, kopf: token ? bearer(token) : {}, daten })
const messwert = (wert, extra = {}) => ({ art: 'gewicht', wert, einheit: 'kg', gemessen_am: '2026-12-20T07:00:00.000Z', notiz: null, ...extra })
const sporttag = { art: 'andere', name: 'Laufen', datum: '2026-12-19', beginn: '2026-12-19T16:00:00.000Z', ende: '2026-12-19T17:00:00.000Z',
  status: 'stattgefunden', intensitaet: 'regulaer', gemeldet_am: '2026-12-19T17:05:00.000Z', notiz: null }

test('Verbindungen: Verwaltung, Rechte, Lesen und Schreiben, Protokoll', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const admin = await adminCookie(u.app)
  const neu = async (name, pw = 'Benutzer-Passwort-1') => {
    const r = await anfrage(u.app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name, anzeigename: name, passwort: pw } })
    assert.equal(r.status, 201, r.body)
    let c = await anmelden(u.app, name, pw)
    c = (await anfrage(u.app, 'POST', '/api/v1/ich/passwort', { cookie: c, daten: { alt: pw, neu: 'Eigenes-Passwort-' + name.length + name.charCodeAt(0) } })).cookie
    return { id: r.json.benutzer.id, cookie: c }
  }
  const anna = await neu('anna'), bert = await neu('bert')

  // Ab Werk: keine Verbindung; nur Admins verwalten
  assert.deepEqual((await anfrage(u.app, 'GET', '/api/v1/verbindungen', { cookie: admin })).json, [])
  assert.equal((await anfrage(u.app, 'GET', '/api/v1/verbindungen', { cookie: anna.cookie })).status, 403)
  assert.equal((await anfrage(u.app, 'POST', '/api/v1/verbindungen', { cookie: anna.cookie, daten: { name: 'x' } })).status, 403)

  // Anlegen: Token genau einmal, ausgeschaltet, nur der Anfang ist später sichtbar
  let r = await anfrage(u.app, 'POST', '/api/v1/verbindungen', { cookie: admin, daten: { name: 'Ernährung', richtung: 'beide', benutzer: [anna.id] } })
  assert.equal(r.status, 201, r.body)
  const token = r.json.token, vid = r.json.verbindung.id
  assert.match(token, /^ksv_[A-Za-z0-9_-]{43}$/)
  assert.equal(r.json.verbindung.aktiv, false, 'ab Werk aus')
  assert.ok(token.startsWith(r.json.verbindung.token_anfang))
  assert.deepEqual(r.json.verbindung.benutzer.map(b => b.name), ['anna'])
  const liste = await anfrage(u.app, 'GET', '/api/v1/verbindungen', { cookie: admin })
  assert.ok(!liste.body.includes(token), 'Token nie wieder sichtbar')
  const { rows: [gespeichert] } = await u.pool.query('SELECT token_hash FROM verbindung WHERE id = $1', [vid])
  assert.equal(gespeichert.token_hash.length, 32, 'nur SHA-256 gespeichert')
  assert.equal((await anfrage(u.app, 'POST', '/api/v1/verbindungen', { cookie: admin, daten: { name: 'Ernährung' } })).status, 409, 'Name eindeutig')
  assert.equal((await anfrage(u.app, 'POST', '/api/v1/verbindungen', { cookie: admin, daten: { name: 'Y', benutzer: [uuid()] } })).status, 400, 'unbekannte Person')

  // Ausgeschaltet: Token gilt nicht
  assert.equal((await von(u.app, 'GET', '/api/v1/verbindung/ich', token)).status, 401)
  r = await anfrage(u.app, 'PATCH', '/api/v1/verbindungen/' + vid, { cookie: admin, daten: { aktiv: true } })
  assert.equal(r.status, 200); assert.equal(r.json.aktiv, true)

  // Anmeldung nur mit gültigem Token; Cookie zählt nicht; keine Herkunftsprüfung nötig
  assert.equal((await von(u.app, 'GET', '/api/v1/verbindung/ich', null)).status, 401)
  assert.equal((await von(u.app, 'GET', '/api/v1/verbindung/ich', 'ksv_' + 'A'.repeat(43))).status, 401)
  assert.equal((await anfrage(u.app, 'GET', '/api/v1/verbindung/ich', { cookie: admin })).status, 401, 'Sitzung reicht nicht')
  r = await von(u.app, 'GET', '/api/v1/verbindung/ich', token)
  assert.equal(r.status, 200)
  assert.deepEqual(r.json.benutzer.map(b => b.name), ['anna'])
  assert.equal(r.json.messarten.gewicht, 'kg')
  assert.deepEqual(r.json.schreiben, ['messwert', 'sporttag'])

  // Die Person sieht im Profil, welche Verbindungen ihre Daten haben
  assert.deepEqual((await anfrage(u.app, 'GET', '/api/v1/ich/verbindungen', { cookie: anna.cookie })).json, [{ name: 'Ernährung', richtung: 'beide' }])
  assert.deepEqual((await anfrage(u.app, 'GET', '/api/v1/ich/verbindungen', { cookie: bert.cookie })).json, [])

  // Daten der App: Anna trägt Gewicht und Profil ein (auch Beschwerden, die die Verbindung nicht sehen darf)
  const app1 = uuid()
  r = await anfrage(u.app, 'POST', '/api/v1/abgleich', { cookie: anna.cookie, daten: { seit: 0, aenderungen: [
    { tabelle: 'messwert', id: app1, version_basis: null, daten: messwert(80), geaendert_geraet: '2026-12-20T07:00:00.000Z' },
    { tabelle: 'profil', id: anna.id, version_basis: null, daten: { geburtsjahr: 1985, groesse_cm: 180, erfahrung: 'etwas', bouldern: true, einschraenkungen: [], beschwerden: ['B-S'], auflagen: [], notiz: 'privat' }, geaendert_geraet: '2026-12-20T07:00:00.000Z' }
  ] } })
  assert.equal(r.status, 200, r.body)
  assert.ok(r.json.ergebnisse.every(e => e.status === 'ok'), r.body)
  assert.ok(!('herkunft' in r.json.aenderungen[0]), 'App bekommt keine Zusatzfelder')

  // Lesen: nur zugeordnete Personen, nur freigegebene Tabellen und Felder, mit Herkunft
  assert.equal((await von(u.app, 'GET', `/api/v1/verbindung/benutzer/${bert.id}/aenderungen`, token)).status, 404, 'Bert nicht zugeordnet')
  assert.equal((await von(u.app, 'GET', `/api/v1/verbindung/benutzer/${uuid()}/aenderungen`, token)).status, 404)
  r = await von(u.app, 'GET', `/api/v1/verbindung/benutzer/${anna.id}/aenderungen?seit=0`, token)
  assert.equal(r.status, 200, r.body)
  const profil = r.json.aenderungen.find(z => z.tabelle === 'profil')
  assert.deepEqual(profil.daten, { geburtsjahr: 1985, groesse_cm: 180 }, 'aus dem Profil nur Größe und Geburtsjahr')
  assert.ok(!r.body.includes('B-S') && !r.body.includes('privat'))
  const mw = r.json.aenderungen.find(z => z.id === app1)
  assert.equal(mw.herkunft, 'app'); assert.equal(mw.daten.wert, 80)
  const stand = r.json.stand
  assert.equal((await von(u.app, 'GET', `/api/v1/verbindung/benutzer/${anna.id}/aenderungen?seit=${stand}`, token)).json.aenderungen.length, 0)

  // Schreiben: Messwert und Sporttag mit Herkunft verbindung:<id>; idempotent; andere Tabellen nicht
  const v1 = uuid(), s1 = uuid()
  const korb = { seit: stand, aenderungen: [
    { tabelle: 'messwert', id: v1, version_basis: null, daten: messwert(79.5, { gemessen_am: '2026-12-21T07:00:00.000Z' }), geaendert_geraet: '2026-12-21T07:00:00.000Z' },
    { tabelle: 'sporttag', id: s1, version_basis: null, daten: sporttag, geaendert_geraet: '2026-12-19T17:05:00.000Z' }
  ] }
  r = await von(u.app, 'POST', `/api/v1/verbindung/benutzer/${anna.id}/aenderungen`, token, korb)
  assert.equal(r.status, 200, r.body)
  assert.deepEqual(r.json.ergebnisse.map(e => e.status), ['ok', 'ok'])
  assert.equal(r.json.ergebnisse[0].zeile.herkunft, 'verbindung:' + vid)
  assert.equal(r.json.aenderungen.length, 2, 'eigene Änderungen kommen zurück')
  const { rows: [h] } = await u.pool.query('SELECT herkunft FROM messwert WHERE id = $1', [v1])
  assert.equal(h.herkunft, 'verbindung:' + vid)
  const nr = (await u.pool.query('SELECT aenderung_nr FROM messwert WHERE id = $1', [v1])).rows[0].aenderung_nr
  r = await von(u.app, 'POST', `/api/v1/verbindung/benutzer/${anna.id}/aenderungen`, token, korb)
  assert.deepEqual(r.json.ergebnisse.map(e => e.status), ['ok', 'ok'])
  assert.equal((await u.pool.query('SELECT aenderung_nr FROM messwert WHERE id = $1', [v1])).rows[0].aenderung_nr, nr, 'gleiche Änderung zweimal: keine neue Nummer')
  assert.equal((await von(u.app, 'POST', `/api/v1/verbindung/benutzer/${anna.id}/aenderungen`, token, { aenderungen: [
    { tabelle: 'profil', id: anna.id, daten: {} }] })).status, 400, 'Profil nicht schreibbar')
  r = await von(u.app, 'POST', `/api/v1/verbindung/benutzer/${anna.id}/aenderungen`, token, { aenderungen: [
    { tabelle: 'messwert', id: uuid(), version_basis: null, daten: messwert(80, { einheit: 'cm' }) }] })
  assert.equal(r.json.ergebnisse[0].status, 'abgelehnt', 'Einheit passt nicht zur Messart')
  // Fremde Zeile (Bert) überschreibt die Verbindung nicht
  const bertWert = uuid()
  await anfrage(u.app, 'POST', '/api/v1/abgleich', { cookie: bert.cookie, daten: { seit: 0, aenderungen: [{ tabelle: 'messwert', id: bertWert, version_basis: null, daten: messwert(90) }] } })
  r = await von(u.app, 'POST', `/api/v1/verbindung/benutzer/${anna.id}/aenderungen`, token, { aenderungen: [
    { tabelle: 'messwert', id: bertWert, version_basis: 1, daten: messwert(1) }] })
  assert.equal(r.json.ergebnisse[0].fehler, 'abgleich.fremd')
  assert.equal((await u.pool.query('SELECT wert FROM messwert WHERE id = $1', [bertWert])).rows[0].wert, '90.00')

  // Die App sieht den Messwert der Verbindung; gleichzeitige Änderung: spätere Gerätezeit gewinnt, Konflikt für Anna sichtbar
  r = await anfrage(u.app, 'POST', '/api/v1/abgleich', { cookie: anna.cookie, daten: { seit: stand, aenderungen: [] } })
  assert.ok(r.json.aenderungen.some(z => z.id === v1 && z.daten.wert === 79.5))
  await anfrage(u.app, 'POST', '/api/v1/abgleich', { cookie: anna.cookie, daten: { seit: 0, aenderungen: [
    { tabelle: 'messwert', id: v1, version_basis: 1, daten: messwert(79, { gemessen_am: '2026-12-21T07:00:00.000Z' }), geaendert_geraet: '2026-12-21T08:00:00.000Z' }] } })
  r = await von(u.app, 'POST', `/api/v1/verbindung/benutzer/${anna.id}/aenderungen`, token, { aenderungen: [
    { tabelle: 'messwert', id: v1, version_basis: 1, daten: messwert(78, { gemessen_am: '2026-12-21T07:00:00.000Z' }), geaendert_geraet: '2026-12-21T07:30:00.000Z' }] })
  assert.equal(r.json.ergebnisse[0].status, 'konflikt')
  assert.equal(r.json.ergebnisse[0].zeile.daten.wert, 79, 'Fassung der App bleibt (spätere Gerätezeit)')
  assert.equal(r.json.ergebnisse[0].zeile.herkunft, 'app')
  assert.equal((await anfrage(u.app, 'GET', '/api/v1/ich/konflikte', { cookie: anna.cookie })).json.length, 1, 'unterlegene Fassung erhalten')

  // Gerätezeit weit in der Zukunft gilt als jetzt (sonst gewönne die Verbindung jeden späteren Konflikt)
  const zukunft = uuid()
  r = await von(u.app, 'POST', `/api/v1/verbindung/benutzer/${anna.id}/aenderungen`, token, { aenderungen: [
    { tabelle: 'messwert', id: zukunft, version_basis: null, daten: messwert(77), geaendert_geraet: '2999-01-01T00:00:00.000Z' }] })
  assert.equal(r.json.ergebnisse[0].status, 'ok')
  assert.ok(new Date(r.json.ergebnisse[0].zeile.geaendert_geraet).getTime() < Date.now() + 60_000, 'auf jetzt begrenzt')

  // Einheiten nur als gemachter Sport (ohne Notiz, Ort, Vorlage); Lesen über POST steht im Protokoll
  const e1 = uuid()
  await anfrage(u.app, 'POST', '/api/v1/abgleich', { cookie: anna.cookie, daten: { seit: 0, aenderungen: [{ tabelle: 'einheit', id: e1, version_basis: null,
    daten: { quelle: 'frei', vorlage_id: null, vorlage_version: null, name: 'Keller', ort_id: null, begonnen_am: '2026-12-20T18:00:00.000Z', beendet_am: '2026-12-20T19:00:00.000Z', regelversion: '1.7', katalogstand: '1.33', notiz: 'Schulter zwickt' } }] } })
  const vorher = (await u.pool.query(`SELECT count(*)::int AS n FROM protokoll WHERE aktion = 'verbindung.gelesen'`)).rows[0].n
  r = await von(u.app, 'POST', `/api/v1/verbindung/benutzer/${anna.id}/aenderungen`, token, { seit: 0, aenderungen: [] })
  const ein = r.json.aenderungen.find(z => z.id === e1)
  assert.deepEqual(Object.keys(ein.daten).sort(), ['beendet_am', 'begonnen_am', 'name', 'quelle'])
  assert.ok(!r.body.includes('Schulter zwickt'))
  assert.equal((await u.pool.query(`SELECT count(*)::int AS n FROM protokoll WHERE aktion = 'verbindung.gelesen'`)).rows[0].n, vorher + 1, 'Lesen über POST protokolliert')
  assert.ok((await u.pool.query(`SELECT count(*)::int AS n FROM protokoll WHERE aktion = 'verbindung.personen'`)).rows[0].n >= 1, 'Abfrage der Personen protokolliert')

  // Richtung: nur lesen darf nicht schreiben, nur schreiben darf nicht lesen
  await anfrage(u.app, 'PATCH', '/api/v1/verbindungen/' + vid, { cookie: admin, daten: { richtung: 'lesen' } })
  assert.equal((await von(u.app, 'POST', `/api/v1/verbindung/benutzer/${anna.id}/aenderungen`, token, { aenderungen: [] })).status, 403)
  await anfrage(u.app, 'PATCH', '/api/v1/verbindungen/' + vid, { cookie: admin, daten: { richtung: 'schreiben' } })
  assert.equal((await von(u.app, 'GET', `/api/v1/verbindung/benutzer/${anna.id}/aenderungen`, token)).status, 403)
  r = await von(u.app, 'POST', `/api/v1/verbindung/benutzer/${anna.id}/aenderungen`, token, { seit: 0, aenderungen: [] })
  assert.equal(r.status, 200); assert.ok(!('aenderungen' in r.json), 'nur schreiben: keine Daten zurück')

  // Person entfernen: kein Zugriff mehr; deaktivierte Person ebenso
  await anfrage(u.app, 'PATCH', '/api/v1/verbindungen/' + vid, { cookie: admin, daten: { richtung: 'beide', benutzer: [anna.id, bert.id] } })
  assert.equal((await von(u.app, 'GET', `/api/v1/verbindung/benutzer/${bert.id}/aenderungen`, token)).status, 200)
  await anfrage(u.app, 'PATCH', '/api/v1/benutzer/' + bert.id, { cookie: admin, daten: { aktiv: false } })
  assert.equal((await von(u.app, 'GET', `/api/v1/verbindung/benutzer/${bert.id}/aenderungen`, token)).status, 404)

  // Token erneuern: altes ungültig
  r = await anfrage(u.app, 'POST', `/api/v1/verbindungen/${vid}/token`, { cookie: admin })
  assert.equal(r.status, 200)
  const token2 = r.json.token
  assert.notEqual(token2, token)
  assert.equal((await von(u.app, 'GET', '/api/v1/verbindung/ich', token)).status, 401)
  assert.equal((await von(u.app, 'GET', '/api/v1/verbindung/ich', token2)).status, 200)

  // Protokoll: Verwaltung und Datenzugriffe, ohne Inhalte; letzter Abgleich gesetzt
  r = await anfrage(u.app, 'GET', `/api/v1/verbindungen/${vid}/protokoll`, { cookie: admin })
  const aktionen = r.json.map(p => p.aktion)
  for (const a of ['verbindung.angelegt', 'verbindung.geaendert', 'verbindung.token_neu', 'verbindung.gelesen', 'verbindung.geschrieben']) assert.ok(aktionen.includes(a), a)
  assert.ok(!r.body.includes('79.5') && !r.body.includes(token2))
  assert.ok((await anfrage(u.app, 'GET', '/api/v1/verbindungen', { cookie: admin })).json[0].letzter_abgleich)

  // Löschen: Token ungültig, geschriebene Daten bleiben
  assert.equal((await anfrage(u.app, 'DELETE', '/api/v1/verbindungen/' + vid, { cookie: admin })).status, 204)
  assert.equal((await von(u.app, 'GET', '/api/v1/verbindung/ich', token2)).status, 401)
  assert.equal((await u.pool.query('SELECT count(*)::int AS n FROM sporttag WHERE id = $1', [s1])).rows[0].n, 1)
  assert.equal((await anfrage(u.app, 'DELETE', '/api/v1/verbindungen/' + vid, { cookie: admin })).status, 404)
})

test('Prüfbericht S2: Lesen über die Verbindung überspringt keine gleichzeitig geschriebene Änderung', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  const admin = await adminCookie(u.app)
  const b = await anfrage(u.app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name: 'anna', anzeigename: 'anna', passwort: 'Benutzer-Passwort-1' } })
  const anna = b.json.benutzer.id
  const v = await anfrage(u.app, 'POST', '/api/v1/verbindungen', { cookie: admin, daten: { name: 'App', benutzer: [anna] } })
  await anfrage(u.app, 'PATCH', '/api/v1/verbindungen/' + v.json.verbindung.id, { cookie: admin, daten: { aktiv: true } })
  const lesen = (seit) => von(u.app, 'GET', `/api/v1/verbindung/benutzer/${anna}/aenderungen?seit=${seit}`, v.json.token)
  const start = (await lesen(0)).json.stand
  // Ein Schreiber wie der Abgleich (Sperre der Person, eine Transaktion) legt einen Messwert und danach einen Sporttag an
  // (Nummern N und N+1) und hält die Tabelle sporttag gesperrt, bis die Anfrage wartet. Liest sie jede Tabelle für sich,
  // sieht sie den Messwert vor dem Commit nicht und den Sporttag danach schon: Stand N+1, der Messwert käme nie mehr.
  const w = await u.pool.connect()
  const mw = uuid(), st = uuid()
  try {
    await w.query('BEGIN')
    await benutzerSperre(w, anna)
    await w.query(`INSERT INTO messwert (id, benutzer_id, art, wert, einheit, gemessen_am) VALUES ($1, $2, 'gewicht', 80, 'kg', now())`, [mw, anna])
    await w.query(`INSERT INTO sporttag (id, benutzer_id, art, datum, status) VALUES ($1, $2, 'andere', current_date, 'stattgefunden')`, [st, anna])
    await w.query('LOCK TABLE sporttag IN ACCESS EXCLUSIVE MODE')
    const antwort = lesen(start)
    for (let i = 0; i < 250; i++) {
      const { rows: [l] } = await u.pool.query(`SELECT count(*)::int AS n FROM pg_locks WHERE NOT granted AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`)
      if (l.n) break
      await new Promise(r => setTimeout(r, 20))
    }
    await w.query('COMMIT')
    const r1 = await antwort
    assert.equal(r1.status, 200, r1.body)
    const r2 = await lesen(r1.json.stand)
    const ids = [...r1.json.aenderungen, ...r2.json.aenderungen].map(z => z.id)
    assert.ok(ids.includes(st), 'Sporttag geliefert')
    assert.ok(ids.includes(mw), 'Messwert nicht übersprungen')
  } finally { w.release() }
})

test('Verbindungen: Ratenbegrenzung', async (t) => {
  const u = await umgebung()
  t.after(() => u.ende())
  let gebremst = false
  for (let i = 0; i < 130 && !gebremst; i++) gebremst = (await von(u.app, 'GET', '/api/v1/verbindung/ich', 'ksv_' + 'B'.repeat(43))).status === 429
  assert.ok(gebremst, 'nach 120 Anfragen je Minute gebremst')
})
