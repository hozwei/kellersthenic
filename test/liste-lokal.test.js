// Die App rechnet Umfang, Ort, Filter, Suche und Reihenfolge der Übungsliste selbst (gemeinsam/uebungsliste.js: anOrt,
// auswaehlen) auf der einmal geholten ganzen Liste. Das Ergebnis muss Zeile für Zeile dem des Servers gleichen.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { adminCookie, anfrage, umgebung } from './hilfe.js'
import { anOrt, auswaehlen, RICHTUNGEN, SORTIERUNGEN } from '../gemeinsam/uebungsliste.js'
import { STATUS } from '../gemeinsam/coach/geraete.js'

const KATALOG = fileURLToPath(new URL('../katalog', import.meta.url))
let u, admin
before(async () => { u = await umgebung({}, { katalog: KATALOG }); admin = await adminCookie(u.app) })
after(() => u?.ende())
const holen = async (methode, url, daten) => { const r = await anfrage(u.app, methode, '/api/v1' + url, { cookie: admin, ...(daten ? { daten } : {}) }); assert.ok(r.status < 300, url + ' ' + r.body?.slice?.(0, 200)); return r.json }

test('Auswahl auf dem Gerät gleicht der des Servers', async () => {
  // Zwei Orte mit Standardgeräten, die Hälfte gewählt; Anpassungen, eine ausgeblendete und eigene Übungen
  const orte = [(await holen('POST', '/orte', { name: 'Keller', katalog_ort: 'keller', standardgeraete: true })).id, (await holen('POST', '/orte', { name: 'Garten', katalog_ort: 'garten', art: 'draussen', standardgeraete: true, reihenfolge: 1 })).id]
  const f = (await holen('GET', '/geraete')).orte.flatMap(o => o.geraete.flatMap(g => g.funktionen))
  await holen('PUT', '/ich/geraeteauswahl', { auswahl: f.map((x, i) => ({ ausfuehrung_id: x.id, gewaehlt: i % 2 === 0 })) })
  await holen('PUT', '/katalog/anpassungen/UEB-000001', { daten: { name: 'Änderung der Installation', level: 4 } })
  await holen('PUT', '/katalog/anpassungen/UEB-000002', { ausgeblendet: true })
  const eigene = (name, extra) => ({ tabelle: 'eigene_uebung', id: crypto.randomUUID(), daten: { name, status: 'privat', muskeln_primaer: ['latissimus'], muskeln_sekundaer: ['bizeps'], funktionen: [], orte: [],
    daten: { art: 'kraft', seite: 'beidseitig', level: 2, technik: 3, start: 'Start' }, ...extra } })
  await holen('POST', '/abgleich', { seit: 0, aenderungen: [eigene('Handtuchrudern', {}), eigene('Ärmel hoch', { orte: ['drinnen'] }), eigene('Ringe eigene', { funktionen: ['ringe'] })] })

  const ganz = await holen('GET', '/katalog/uebungen?status=alle')
  assert.ok(ganz.anzahl > 1000 && ganz.uebungen.some(x => x.eigene) && ganz.uebungen.some(x => x.angepasst) && !ganz.uebungen.some(x => x.id === 'UEB-000002'))
  const b = await holen('GET', '/katalog/begriffe')
  const wahl = (l, i) => l[i % l.length]
  let gleich = 0, treffer = 0
  const pruefen = async (filter) => {
    const p = new URLSearchParams(Object.entries(filter).map(([k, v]) => [k, String(v)]))
    const server = await holen('GET', '/katalog/uebungen?' + p)
    const geraet = auswaehlen(anOrt(ganz.uebungen, filter.ort), { status: 'verfuegbar', ...filter })
    assert.deepEqual(geraet, server.uebungen, String(p))
    assert.equal(geraet.length, server.anzahl)
    assert.deepEqual(ganz.orte, server.orte)
    gleich++; treffer += geraet.length
  }
  for (const status of ['alle', ...STATUS]) for (const ort of ['', ...orte]) await pruefen({ status, ...(ort ? { ort } : {}) })
  for (const sortierung of SORTIERUNGEN) for (const richtung of RICHTUNGEN) await pruefen({ status: 'alle', sortierung, richtung })
  for (const funktion of b.funktionen_genutzt) await pruefen({ funktion, status: 'alle' })
  for (const bereich of b.bereiche) await pruefen({ bereich })
  for (const q of ['klimm', 'LATZUG', 'ä', ' handtuch ', 'UEB-0001', 'gibtesnicht', 'änderung', 'zug eng']) await pruefen({ q, status: 'alle' })
  // Gemischt: fester Ablauf statt Zufall, damit ein Fehler wieder auftritt
  const muskeln = Object.keys(b.muskeln)
  for (let i = 0; i < 60; i++) {
    await pruefen({
      status: wahl(['alle', 'verfuegbar', 'nicht_gewaehlt'], i), sortierung: wahl(SORTIERUNGEN, i), richtung: wahl(RICHTUNGEN, i >> 1),
      ...(i % 3 ? { ort: wahl(orte, i) } : {}), ...(i % 4 === 1 ? { stufe: wahl(['1,2', '3', '4,5'], i) } : {}), ...(i % 5 === 2 ? { technik: wahl(['1', '2,3', '5'], i) } : {}),
      ...(i % 2 ? { muskel: wahl(muskeln, i * 7) } : {}), ...(i % 6 === 3 ? { bereich: wahl(b.bereiche, i) } : {}), ...(i % 7 === 4 ? { q: wahl(['zug', 'eng', 'hand', 'press'], i) } : {})
    })
  }
  assert.ok(gleich > 100 && treffer > 5000, `${gleich} Abfragen, ${treffer} Treffer`)
})
