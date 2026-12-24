// Übungsliste (Filter, Reihenfolge) und Standardbestand der Geräte (Handytest, Befunde 7 und 8).
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { adminCookie, anfrage, umgebung } from './hilfe.js'
import { geraeteMerkmale, passt, sortieren, stufenLesen } from '../gemeinsam/uebungsliste.js'
import { anforderungen, bewerten, FUNKTIONEN, STANDARDGERAETE, TYPEN } from '../gemeinsam/coach/geraete.js'
import { standardbestand } from '../server/katalog/standardgeraete.js'

const KATALOG = fileURLToPath(new URL('../katalog', import.meta.url))
const katalog = JSON.parse(readFileSync(KATALOG + '/Katalog.json', 'utf8'))
const waehlbar = katalog.filter(e => e.ordnung?.liste === 'Auswahl')
let u, admin
before(async () => { u = await umgebung({}, { katalog: KATALOG }); admin = await adminCookie(u.app) })
after(() => u?.ende())
const hole = async (abfrage) => { const r = await anfrage(u.app, 'GET', '/api/v1/katalog/uebungen?' + abfrage, { cookie: admin }); assert.equal(r.status, 200, abfrage + ' ' + r.body?.slice?.(0, 200)); return r.json }

test('Filter: Stufen, Technik, Animation, Gerät und Suche', () => {
  const x = { id: 'UEB-000001', name: 'Latzug', grunduebung: 'Latzug', variante: 'eng', bereich: 'Ziehen', level: 2, technik: 3, geraet: 'maxxus_81', funktionen: ['kabel_oben'],
    animation: null, muskeln_primaer: ['latissimus'], muskeln_sekundaer: ['bizeps'] }
  assert.ok(passt(x, {}))
  assert.ok(passt(x, { stufe: [1, 2], technik: '3', funktion: 'kabel_oben', muskel: 'bizeps', q: 'ENG' }))
  assert.ok(!passt(x, { stufe: '1,3' })); assert.ok(!passt(x, { technik: [1] })); assert.ok(!passt(x, { animation: true })); assert.ok(!passt(x, { animation: 'true' }))
  assert.ok(passt(x, { animation: 'false' })); assert.ok(!passt(x, { funktion: 'ohne' })); assert.ok(!passt(x, { muskel: 'bizeps', rolle: 'primaer' }))
  assert.ok(passt({ ...x, animation: { id: 'latzug' } }, { animation: true }))
  assert.ok(!passt({ ...x, level: null }, { stufe: [1, 2, 3, 4, 5] }), 'ohne Angabe nur ohne Stufenfilter')
  assert.deepEqual(stufenLesen('1,9,3,x'), [1, 3]); assert.deepEqual(stufenLesen(undefined), []); assert.deepEqual(stufenLesen([]), [])
  assert.deepEqual(geraeteMerkmale([[]]), ['ohne']); assert.deepEqual(geraeteMerkmale([[]], ['bank']), ['bank']); assert.deepEqual(geraeteMerkmale(null), [])
  assert.deepEqual(geraeteMerkmale([['baender', 'sprossenwand'], ['baender', 'reck']]), ['baender', 'sprossenwand', 'reck'])
})

test('Reihenfolge: auf- und absteigend, Gleiches bleibt in Katalogreihenfolge, ohne Angabe am Ende', () => {
  const l = [{ id: 'a', name: 'Übung 10', level: 3 }, { id: 'b', name: 'Übung 2', level: 1 }, { id: 'c', name: 'ausfallschritt', level: null }, { id: 'd', name: 'Zug', level: 3 }]
  const ids = (nach, richtung) => sortieren(l, nach, richtung).map(x => x.id).join('')
  assert.equal(ids(), 'abcd'); assert.equal(ids('katalog', 'ab'), 'dcba')
  assert.equal(ids('stufe', 'auf'), 'badc'); assert.equal(ids('stufe', 'ab'), 'adbc')
  assert.equal(ids('name', 'auf'), 'cbad'); assert.equal(ids('name', 'ab'), 'dabc')
  assert.equal(l.map(x => x.id).join(''), 'abcd', 'Eingabe unverändert')
})

test('Übungsliste: Filter und Sortierung über die Schnittstelle', async () => {
  const alle = await hole('status=alle')
  const schwer = await hole('status=alle&stufe=4,5')
  assert.ok(schwer.anzahl > 0 && schwer.anzahl < alle.anzahl); assert.ok(schwer.uebungen.every(x => x.level >= 4))
  assert.equal(schwer.anzahl, alle.uebungen.filter(x => x.level >= 4).length)
  assert.ok((await hole('status=alle&technik=1')).uebungen.every(x => x.technik === 1))
  const ab = (await hole('status=alle&sortierung=stufe&richtung=ab')).uebungen.map(x => x.level)
  assert.equal(ab.length, alle.anzahl); assert.ok(ab.every((n, i) => !i || n <= ab[i - 1])); assert.equal(ab[0], 5)
  const nachName = (await hole('status=alle&sortierung=name')).uebungen.map(x => x.name)
  assert.ok(nachName.every((n, i) => !i || nachName[i - 1].localeCompare(n, 'de', { numeric: true, sensitivity: 'base' }) <= 0))
  const ringe = await hole('status=alle&funktion=ringe')
  assert.ok(ringe.anzahl > 10 && ringe.uebungen.every(x => x.funktionen.includes('ringe')))
  assert.ok((await hole('status=alle&funktion=ohne')).uebungen.every(x => x.funktionen.includes('ohne')))
  assert.equal((await hole('status=alle&animation=true')).anzahl, 0, 'ohne Modell-Paket keine Animation')
  for (const falsch of ['stufe=6', 'stufe=1;2', 'technik=x', 'sortierung=zufall', 'richtung=quer', 'funktion=gibtsnicht', 'animation=ja']) {
    assert.equal((await anfrage(u.app, 'GET', '/api/v1/katalog/uebungen?' + falsch, { cookie: admin })).status, 400, falsch)
  }
  const b = (await anfrage(u.app, 'GET', '/api/v1/katalog/begriffe', { cookie: admin })).json
  assert.ok(b.funktionen_genutzt.includes('ohne') && b.funktionen_genutzt.includes('kabel_oben')); assert.ok(!b.funktionen_genutzt.includes('giboard_duo'))
  assert.ok(b.bereiche.length > 3 && !b.bereiche.some(x => /ohne aktive/.test(x)))
})

test('Offline-Übersicht trägt, was Filter und Sortierung brauchen', async () => {
  const ix = (await anfrage(u.app, 'GET', '/api/v1/offline', { cookie: admin })).json
  const zeilen = (await anfrage(u.app, 'GET', ix.katalog.uebersicht, { cookie: admin })).json.uebungen
  const abfrage = { stufe: '2,3', technik: '3', funktion: 'kurzhanteln' }
  const online = await hole('status=alle&sortierung=name&richtung=ab&' + new URLSearchParams(abfrage))
  assert.deepEqual(sortieren(zeilen.filter(x => passt(x, abfrage)), 'name', 'ab').map(x => x.id), online.uebungen.map(x => x.id)); assert.ok(online.anzahl > 5)
})

test('Standardgeräte decken je Lage alle Geräte ab, zu denen es Übungen gibt', () => {
  for (const [lage, passtOrt] of [['drinnen', o => o === 'drinnen'], ['draussen', o => o.startsWith('draußen')]]) {
    const geraete = STANDARDGERAETE.filter(g => g.lage.includes(lage))
    const f = geraete.flatMap(g => g.funktionen)
    assert.equal(new Set(f).size, f.length, lage + ': jede Funktion einmal')
    const ohne = waehlbar.filter(e => {
      const moeglich = e.umgebung.ort_moeglich
      if (moeglich?.length && !moeglich.some(passtOrt)) return false
      const { alternativen, bankZusatz } = anforderungen(e)
      return alternativen && !alternativen.some(a => [...a, ...bankZusatz].every(x => f.includes(x)))
    }).map(e => e.id)
    assert.deepEqual(ohne, [], lage + ': Übungen ohne auswählbares Gerät')
  }
  for (const g of STANDARDGERAETE) { assert.ok(TYPEN[g.typ], g.typ); assert.ok(g.funktionen.every(x => FUNKTIONEN[x]), g.name) }
})

test('Standardbestand: einmal, ohne Ort zwei Orte mit allen Geräten, nichts gewählt', async () => {
  const n = await standardbestand(u.pool)
  assert.deepEqual(n.map(x => x.ort), ['Zuhause', 'Im Freien'])
  const orte = async () => (await anfrage(u.app, 'GET', '/api/v1/geraete', { cookie: admin })).json.orte
  let o = await orte()
  assert.deepEqual(o.map(x => [x.name, x.art, x.geraete.length]), [['Zuhause', 'drinnen', n[0].geraete], ['Im Freien', 'draussen', n[1].geraete]])
  assert.equal(o[0].geraete.length, STANDARDGERAETE.filter(g => g.lage.includes('drinnen')).length)
  assert.equal(o[0].geraete[0].name, 'Kurzhanteln', 'Reihenfolge der Liste')
  assert.ok(o.every(x => x.geraete.every(g => g.funktionen.length && g.funktionen.every(f => !f.gewaehlt))))
  // Wer ein Gerät ankreuzt, bekommt sofort die Übungen dazu
  const vorher = (await hole('funktion=kurzhanteln')).anzahl
  const kh = o[0].geraete[0].funktionen[0].id
  assert.equal((await anfrage(u.app, 'PUT', '/api/v1/ich/geraeteauswahl', { cookie: admin, daten: { auswahl: [{ ausfuehrung_id: kh, gewaehlt: true }] } })).status, 200)
  assert.equal(vorher, 0); assert.ok((await hole('funktion=kurzhanteln')).anzahl > 50)
  // Gelöscht bleibt gelöscht, auch beim nächsten Start; der Admin kann ergänzen
  const stab = o[0].geraete.find(g => g.name === 'Gymnastikstab')
  await anfrage(u.app, 'DELETE', '/api/v1/geraete/' + stab.id, { cookie: admin })
  assert.equal(await standardbestand(u.pool), null)
  assert.ok(!(await orte())[0].geraete.some(g => g.name === 'Gymnastikstab'))
  assert.deepEqual((await anfrage(u.app, 'POST', `/api/v1/orte/${o[0].id}/standardgeraete`, { cookie: admin })).json, { anzahl: 1 })
  o = await orte()
  assert.ok(o[0].geraete.some(g => g.name === 'Gymnastikstab')); assert.equal(o[0].geraete[0].funktionen[0].gewaehlt, true, 'Auswahl bleibt')
  assert.equal((await anfrage(u.app, 'POST', '/api/v1/orte/00000000-0000-7000-8000-000000000000/standardgeraete', { cookie: admin })).status, 404)
})

test('Standardbestand an vorhandenen Orten: ergänzt nur, was fehlt', async () => {
  const v = await umgebung()
  try {
    const chef = await adminCookie(v.app)
    const keller = (await anfrage(v.app, 'POST', '/api/v1/orte', { cookie: chef, daten: { name: 'Keller', katalog_ort: 'keller' } })).json.id
    await anfrage(v.app, 'POST', '/api/v1/geraete', { cookie: chef, daten: { ort_id: keller, typ: 'maxxus_81', name: 'Meine Station', hersteller: 'MAXXUS' } })
    const mit = await anfrage(v.app, 'POST', '/api/v1/orte', { cookie: chef, daten: { name: 'Halle', standardgeraete: true, reihenfolge: 1 } })
    assert.equal(mit.status, 201)
    assert.equal((await anfrage(v.app, 'POST', '/api/v1/orte', { cookie: chef, daten: { name: 'halle', standardgeraete: true } })).status, 409)
    const n = await standardbestand(v.pool)
    assert.deepEqual(n.map(x => x.ort), ['Keller', 'Halle']); assert.equal(n[1].geraete, 0, 'dort stehen schon alle')
    const [k, h] = (await anfrage(v.app, 'GET', '/api/v1/geraete', { cookie: chef })).json.orte
    assert.equal(k.geraete[0].name, 'Meine Station', 'Eigenes zuerst'); assert.equal(k.geraete[0].hersteller, 'MAXXUS')
    const namen = k.geraete.map(g => g.name)
    for (const doppelt of ['Kraftstation', 'Trainingsbank', 'Klimmzugstange']) assert.ok(!namen.includes(doppelt), doppelt + ' steckt schon in der Station')
    assert.ok(namen.includes('Kurzhanteln') && namen.includes('Sprossenwand')); assert.equal(h.geraete.length, STANDARDGERAETE.filter(g => g.lage.includes('drinnen')).length)
    const f = k.geraete.flatMap(g => g.funktionen.map(x => x.funktion)); assert.equal(new Set(f).size, f.length, 'keine Funktion doppelt')
  } finally { await v.ende() }
})

test('Ortsangabe „Gerät fehlt“: Steht das Gerät dort jetzt im Bestand, entscheidet die Auswahl', () => {
  const box = { liste: 'Auswahl', keller: 'Gerät fehlt', garten: 'Gerät fehlt', ort_moeglich: null, alternativen: [['sprungbox']], bank_zusatz: [] }
  const ort = { katalog_ort: 'keller', art: 'drinnen' }, f = (gewaehlt) => new Map([['sprungbox', { bestand: true, gesperrt: false, gewaehlt }], ['sz_hantel', { bestand: true, gesperrt: false, gewaehlt: true }]])
  assert.equal(bewerten(box, ort, new Map()).status, 'nicht_verfuegbar')
  assert.equal(bewerten(box, ort, f(false)).status, 'nicht_gewaehlt'); assert.equal(bewerten(box, ort, f(true)).status, 'verfuegbar')
  // SZ-Hantel: Dort fehlt eine Ablage mit Sicherung, nicht die Hantel; das bleibt gesperrt
  assert.equal(bewerten({ ...box, alternativen: [['sz_hantel']] }, ort, f(true)).status, 'nicht_verfuegbar')
  assert.equal(bewerten({ ...box, keller: 'Gesperrt' }, ort, f(true)).status, 'gesperrt_am_ort')
})
