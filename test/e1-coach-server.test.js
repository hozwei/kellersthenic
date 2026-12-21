// Paket E1 im Server: Migration 0012 (Ziel mit Ausgangswert, Erfolgen, „Andere Vorbereitung“; Sporttag mit Bereichen; neue
// Schlüssel des Coach-Zustands), Abgleich älterer App-Stände ohne die neuen Felder, „Heute frei“ und heute nicht verfügbare
// Geräte im Vorschlag des Servers, Bedarf je Ort in /offline.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { umgebung, anfrage, anmelden, adminCookie, geprueft } from './hilfe.js'

const uuid = () => crypto.randomUUID()
const eintrag = (id, grund, primaer, geraet = 'none') => geprueft({
  id, name: 'Übung ' + id.slice(-3), level: 1, technik: 1, seite: 'Beidseitig gleichzeitig', art: 'Kraft', start: 'Start', version: { aufgenommen: '1.0', geaendert: '1.0' },
  muskeln: { primaer, sekundaer: [], stabilisierend: [] }, sicherheit: { pruefung: 'NICHT_BEWERTET' },
  umgebung: { geraet, keller: 'Grundsätzlich möglich', garten: 'Grundsätzlich möglich', ort_moeglich: ['drinnen'], bank: null },
  phasen: [], ordnung: { grund_id: grund, grunduebung: grund, bereich: 'Test', variante: 'V', liste: 'Auswahl', reihenfolge: Number(id.slice(4)) }
}, {})
async function katalog(liste) {
  const o = await mkdtemp(join(tmpdir(), 'ks-e1-kat-'))
  await writeFile(join(o, 'Katalog.json'), JSON.stringify(liste))
  await writeFile(join(o, 'Grunduebungen.json'), JSON.stringify({ version: '1.0', stand: '2026-12-20', grunduebungen: [], archiv: [] }))
  await writeFile(join(o, 'Begriffe.json'), JSON.stringify({ muskel: { latissimus: 'Latissimus', quadrizeps: 'Quadrizeps' } }))
  return o
}
// Eine Übung braucht die Klimmzugstange, eine kommt ohne Gerät aus.
const LISTE = [eintrag('UEB-000701', 'GRU-701', ['latissimus'], 'bar'), eintrag('UEB-000702', 'GRU-702', ['quadrizeps'])]

test('E1 im Server', async (t) => {
  const u = await umgebung({}, { katalog: await katalog(LISTE) })
  t.after(() => u.ende())
  const { app, pool } = u
  const admin = await adminCookie(app)
  const r0 = await anfrage(app, 'POST', '/api/v1/benutzer', { cookie: admin, daten: { name: 'carla', anzeigename: 'carla' } })
  const c0 = await anmelden(app, 'carla', r0.json.passwort)
  const carla = { id: r0.json.benutzer.id, cookie: (await anfrage(app, 'POST', '/api/v1/ich/passwort', { cookie: c0, daten: { alt: r0.json.passwort, neu: 'Training-Passwort-9' } })).cookie }
  const ab = (aenderungen) => anfrage(app, 'POST', '/api/v1/abgleich', { cookie: carla.cookie, daten: { seit: 0, aenderungen } })
  // Änderung einer vorhandenen Zeile mit der Version des Servers (sonst Konflikt); Zustand über den Schlüssel.
  const version = async (tabelle, id) => (await pool.query(`SELECT version FROM ${tabelle} WHERE id = $1`, [id])).rows[0]?.version
  const zustandSetzen = async (schluessel, daten) => {
    const z = (await pool.query('SELECT id, version FROM coach_zustand WHERE benutzer_id = $1 AND schluessel = $2', [carla.id, schluessel])).rows[0]
    return ab([{ tabelle: 'coach_zustand', id: z?.id || uuid(), ...(z ? { version_basis: z.version } : {}), daten: { schluessel, daten } }])
  }
  const vorschlag = (daten) => anfrage(app, 'POST', '/api/v1/coach/vorschlag', { cookie: carla.cookie, daten: { zone: 'Europe/Berlin', aktion: 'vorschlag', minuten: 25, ...daten } })

  const ziel = uuid()
  await t.test('Migration 0012 und Abgleich: neue Felder, ältere App-Stände ohne sie, Schlüssel des Zustands', async () => {
    const alt = { art: 'kraft', text: 'Stärker', beobachtung: 'zehn Klimmzüge', fokus: [], rang: 1, aktiv: true, abschluss: null }
    let r = await ab([{ tabelle: 'ziel', id: ziel, daten: alt }])
    assert.equal(r.json.ergebnisse[0].status, 'ok', 'ohne die neuen Felder (älterer App-Stand)')
    const z = r.json.aenderungen.find(x => x.tabelle === 'ziel').daten
    assert.equal(z.ausgangswert, null); assert.deepEqual(z.erfolge, []); assert.equal(z.vorbereitung_ab, null)
    const erfolge = [{ am: '2026-12-16T17:00:00.000Z', kriterium: 'zehn Klimmzüge', ausgangswert: 'drei' }]
    r = await ab([{ tabelle: 'ziel', id: ziel, version_basis: await version('ziel', ziel), daten: { ...alt, ausgangswert: 'drei', erfolge, vorbereitung_ab: '2026-12-16T17:00:00.000Z' } }])
    assert.equal(r.json.ergebnisse[0].status, 'ok')
    // Ein älterer App-Stand überschreibt die neuen Felder nicht
    r = await ab([{ tabelle: 'ziel', id: ziel, version_basis: await version('ziel', ziel), daten: { ...alt, text: 'Viel stärker' } }])
    assert.equal(r.json.ergebnisse[0].status, 'ok')
    const neu = (await pool.query('SELECT text, ausgangswert, erfolge, vorbereitung_ab, groesse FROM ziel WHERE id = $1', [ziel])).rows[0]
    assert.equal(neu.text, 'Viel stärker'); assert.equal(neu.ausgangswert, 'drei'); assert.deepEqual(neu.erfolge, erfolge); assert.ok(neu.vorbereitung_ab)
    assert.ok(neu.groesse > 40, 'Größe zählt Ausgangswert und Erfolge')
    const zuViel = Array.from({ length: 21 }, () => erfolge[0])
    assert.equal((await ab([{ tabelle: 'ziel', id: uuid(), daten: { ...alt, erfolge: zuViel } }])).json.ergebnisse[0].status, 'abgelehnt')
    const sport = { art: 'andere', name: 'Rudern', datum: '2026-12-16', beginn: null, ende: null, status: 'stattgefunden', intensitaet: 'regulaer', gemeldet_am: null, notiz: null }
    r = await ab([{ tabelle: 'sporttag', id: uuid(), daten: { ...sport, bereiche: ['zug', 'rumpf'] } }, { tabelle: 'sporttag', id: uuid(), daten: sport },
      { tabelle: 'sporttag', id: uuid(), daten: { ...sport, bereiche: ['ohr'] } }])
    assert.deepEqual(r.json.ergebnisse.map(e => e.status), ['ok', 'ok', 'abgelehnt'])
    const k = (schluessel, daten) => ({ tabelle: 'coach_zustand', id: uuid(), daten: { schluessel, daten } })
    r = await ab([k('heute', { ab: new Date().toISOString(), frei: false, geraete: [uuid()] }),
      k('wunsch', { tage: [1, 3], fenster: [{ tag: 3, von: '18:00', bis: '18:40' }], haeufigkeit: 3 }),
      k('rueckfrage:' + uuid(), { antwort: 'unklar', gezeigt: new Date().toISOString() }), k('neubewertung:UEB-000701', { ab: new Date().toISOString() }),
      k('ausblenden:GRU-701', { aus: true }),
      k('wunsch2', {}), k('wunsch', { fenster: [{ tag: 9, von: '18:00', bis: '19:00' }] }), k('heute', { geraete: ['kein-uuid'] })])
    assert.deepEqual(r.json.ergebnisse.map(e => e.status), ['ok', 'ok', 'ok', 'ok', 'ok', 'abgelehnt', 'abgelehnt', 'abgelehnt'])
    // Die Prüfung in der Datenbank kennt dieselben Schlüssel
    await assert.rejects(pool.query(`INSERT INTO coach_zustand (id, benutzer_id, schluessel) VALUES ($1, $2, 'rueckfrage:x')`, [uuid(), carla.id]))
    await pool.query(`INSERT INTO coach_zustand (id, benutzer_id, schluessel) VALUES ($1, $2, 'neubewertung:UEB-000702')`, [uuid(), carla.id])
  })

  // Ort mit zwei Geräten, die beide eine Klimmzugstange haben
  const o = await anfrage(app, 'POST', '/api/v1/orte', { cookie: admin, daten: { name: 'Keller', katalog_ort: null } })
  const stange = await anfrage(app, 'POST', '/api/v1/geraete', { cookie: admin, daten: { ort_id: o.json.id, typ: 'klimmzugstange', name: 'Stange' } })
  const sprossen = await anfrage(app, 'POST', '/api/v1/geraete', { cookie: admin, daten: { ort_id: o.json.id, typ: 'sprossenwand', name: 'Sprossenwand' } })
  const best = await anfrage(app, 'GET', '/api/v1/geraete', { cookie: carla.cookie })
  const alle = best.json.orte.flatMap(x => x.geraete.flatMap(g => g.funktionen))
  await anfrage(app, 'PUT', '/api/v1/ich/geraeteauswahl', { cookie: carla.cookie, daten: { auswahl: alle.map(f => ({ ausfuehrung_id: f.id, gewaehlt: true })) } })
  const heute = async (felder) => {
    const r = await zustandSetzen('heute', { ab: new Date().toISOString(), frei: false, geraete: [], ...felder })
    assert.equal(r.json.ergebnisse[0].status, 'ok')
  }

  await t.test('Heute nicht verfügbar: nur für heute, eine zweite Stange genügt; Bedarf je Ort in /offline', async () => {
    await heute({})
    const mit = await vorschlag({})
    assert.equal(mit.json.entscheidung.daten.art, 'VORSCHLAG')
    const ids = (r) => r.json.entscheidung.daten.daten.einheit?.uebungen.map(b => b.uebung_id) || []
    const ohneGeraet = (r) => r.json.entscheidung.daten.daten.ausgeschlossen?.geraet?.anzahl || 0
    assert.equal(ohneGeraet(mit), 0)
    await heute({ geraete: [stange.json.id] })
    assert.equal(ohneGeraet(await vorschlag({})), 0, 'die Sprossenwand hat auch eine Stange')
    await heute({ geraete: [stange.json.id, sprossen.json.id] })
    const ohne = await vorschlag({})
    assert.equal(ohneGeraet(ohne), 1)
    assert.ok(!ids(ohne).includes('UEB-000701'))
    // Von gestern gilt nicht
    await zustandSetzen('heute', { ab: new Date(Date.now() - 2 * 86400000).toISOString(), frei: false, geraete: [stange.json.id, sprossen.json.id] })
    assert.equal(ohneGeraet(await vorschlag({})), 0)
    const off = await anfrage(app, 'GET', '/api/v1/offline', { cookie: carla.cookie })
    assert.equal(off.status, 200)
    const b = off.json.heute_geraete
    assert.deepEqual(b.geraete.map(g => g.name).sort(), ['Sprossenwand', 'Stange'])
    const je = b.je[o.json.id]
    assert.deepEqual(je.anbieter.klimmzugstange.sort(), [stange.json.id, sprossen.json.id].sort())
    assert.ok(je.uebungen['UEB-000701'].every(i => je.alternativen[i].includes('klimmzugstange')))
  })

  await t.test('Heute frei im Server: gespeichert, aufgehoben; Notiz der Anfrage bleibt in der Entscheidung', async () => {
    await heute({ frei: true })
    assert.equal((await vorschlag({})).json.entscheidung.daten.art, 'FREI')
    await heute({ frei: false })
    const r = await vorschlag({ heute: { notiz: 'Wenig Schlaf' } })
    assert.equal(r.json.entscheidung.daten.art, 'VORSCHLAG')
    assert.equal(r.json.entscheidung.daten.daten.anfrage.heute.notiz, 'Wenig Schlaf')
    assert.equal((await vorschlag({ heute: { notiz: 'x'.repeat(301) } })).status, 400)
    assert.equal((await vorschlag({ heute: { notiz: 'a\u0000b' } })).status, 400, 'NUL abgelehnt (jsonb)')
  })
})
