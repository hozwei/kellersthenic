// Fachkonzept 1.8: Bewegungsmuster, Stammübungen, Zielniveau, Vorgaben und Schritte, Zeitnutzung, ruhige Einheit (ohne Datenbank).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import * as C from '../gemeinsam/coach/index.js'
import { anforderungen, bewerten, STANDARDGERAETE } from '../gemeinsam/coach/geraete.js'
import { zurueckgestellte } from '../gemeinsam/coach/alltag.js'
import { geprueft } from './hilfe.js'

const ZONE = 'Europe/Berlin'
const KATALOG_DATEI = new URL('../katalog/Katalog.json', import.meta.url)
const ohneKatalog = !existsSync(KATALOG_DATEI) && 'katalog/ fehlt'

let nr = 500
function uebung(id, o = {}) {
  const d = { id, art: o.art || 'Kraft', belastungsart: 'Dynamisch mit kontrollierter Umkehr', seite: 'Beidseitig gleichzeitig',
    muskeln: { primaer: o.primaer || ['latissimus'], sekundaer: [], stabilisierend: [] }, umgebung: { geraet: o.geraet || 'none', ...(o.station ? { kraftstation: { station: o.station } } : {}) },
    training: {}, verbindungen: o.verbindungen || [], sicherheit: { pruefung: 'NICHT_BEWERTET' }, bouldern: { nutzen: 'x' } }
  return { id, name: o.name || id, grund_id: o.grund_id || 'GRU-' + (++nr), grunduebung: null, level: o.level ?? 2, muskeln_primaer: d.muskeln.primaer, muskeln_sekundaer: [],
    animation: null, waehlbar: true, coach: C.coachMerkmale(geprueft(d, o.pr || {})) }
}
const ziel = (art, rang = 1, mehr = {}) => ({ id: 'z' + rang, art, rang, aktiv: true, ...mehr })
const LEICHT = { stufe: 'leicht', saetze: 1, wiederholungen: 5, pause_s: 90 }
const REG = (w = 8, saetze = 2, mehr = {}) => ({ stufe: 'regulaer', saetze, wiederholungen: w, pause_s: 120, ...mehr })
const ein = (id, beginn, u, soll, antwort = 'erledigt', mehr = {}) => ({ id, quelle: 'coach', begonnen_am: beginn, beendet_am: new Date(new Date(beginn).getTime() + 30 * 60000).toISOString(),
  uebungen: [{ id: id + '-0', uebung_id: u.id, soll, saetze: soll.saetze, antwort, angebot: null, letzter_satz: null, ...mehr }] })
const plan = (katalog, mehr = {}) => C.entscheide({ jetzt: '2026-12-16T18:00:00+01:00', zone: ZONE, aktion: 'vorschlag', minuten: 30, profil: { bouldern: false, erfahrung: 'etwas' }, ziele: [ziel('kraft')],
  sporttage: [], einheiten: [], tests: [], katalog: { version: '1.33', uebungen: katalog }, verfuegbar: katalog.map(u => u.id), ...mehr })
const block = (r, id) => r.einheit?.uebungen.find(u => u.uebung_id === id)
const ids = (r) => (r.einheit?.uebungen || []).map(u => u.uebung_id)
const tage = (n, ab = '2026-12-14') => Array.from({ length: n }, (_, i) => C.datumPlus(ab, -2 * (n - 1 - i)) + 'T18:00:00+01:00')

test('Aufbau: fester Teil, Höchstzahl der Übungen und Dauer nach der Zeit', () => {
  assert.deepEqual([10, 14, 15, 16, 28, 29, 30, 43, 44, 45, 90].map(C.festerTeil), [5, 6, 7, 8, 8, 9, 10, 10, 11, 12, 12])
  assert.deepEqual([20, 45, 60].map(C.bloeckeMax), [5, 6, 7])
  assert.deepEqual([5, 10, 20, 40].map(a => C.mitFestemTeil(a).minuten), [10, 18, 28, 52])
  // Mehr Zeit heißt nie weniger Übungszeit
  for (let m = 6; m <= 90; m++) assert.ok(m - C.festerTeil(m) >= m - 1 - C.festerTeil(m - 1), `${m} Minuten`)
})

test('Zielniveau: Ausgangswert aus der Erfahrung, danach aus den Rückmeldungen', () => {
  assert.deepEqual(['neu', 'etwas', 'regelmaessig', 'erfahren', undefined].map(e => C.zielniveau([], e)), [1, 2, 3, 3, 1])
  const t = (level, antwort, stufe = 'regulaer') => ({ level, stufe, antwort })
  assert.equal(C.zielniveau([t(2, 'zu_einfach'), t(2, 'zu_einfach')], 'etwas'), 3, 'zweimal „Zu einfach“ hebt um eins')
  assert.equal(C.zielniveau([t(2, 'zu_einfach'), t(2, 'erledigt')], 'etwas'), 2)
  assert.equal(C.zielniveau([t(4, 'erledigt')], 'etwas'), 4, 'eine bestätigte schwerere Übung zählt')
  assert.equal(C.zielniveau([t(2, 'zu_einfach', 'leicht')], 'etwas'), 2, 'das leichte Kennenlernen hebt nichts')
  assert.equal(C.zielniveau([t(3, 'zu_schwer', 'leicht')], 'regelmaessig'), 2)
  assert.equal(C.zielniveau([t(3, 'zu_schwer')], 'regelmaessig'), 3, 'einmal „Zu schwer“ in der normalen Stufe senkt nur die Vorgabe')
  assert.equal(C.zielniveau([t(3, 'zu_schwer'), t(3, 'zu_schwer')], 'regelmaessig'), 2)
})

test('Muster: alle Grundübungen des Katalogs sind zugeordnet; Beinstrecken ist Ergänzung', { skip: ohneKatalog }, () => {
  const k = JSON.parse(readFileSync(KATALOG_DATEI, 'utf8'))
  const fehlt = new Set(k.filter(d => d.ordnung?.grund_id && !C.musterBekannt(d.ordnung.grund_id)).map(d => d.ordnung.grund_id))
  assert.deepEqual([...fehlt], [])
  const von = (id) => { const d = k.find(x => x.id === id); return C.musterVon({ grund_id: d.ordnung.grund_id, coach: C.coachMerkmale(d) }) }
  assert.deepEqual(von('UEB-000354'), { muster: 'plus_knie', linie: 'strecken', grund: false })
  assert.deepEqual(von('UEB-000296'), { muster: 'zug', linie: 'senkrecht', grund: true })
  // Verstellbares Gewicht: am Latzug und mit Kurzhanteln ja, am festen Klimmzugrahmen und an der fixierten Stange nein
  const lastbar = (id) => C.coachMerkmale(k.find(x => x.id === id)).lastbar
  assert.deepEqual(['UEB-000296', 'UEB-000370', 'UEB-000337', 'UEB-000875'].map(lastbar), [true, true, false, false])
})

test('Neue Übung: passendes Niveau vor neuer Richtung, mit verstellbarem Gewicht zuerst, seltener Getauschtes zuerst', () => {
  const k = (id, level, geraet) => ({ u: uebung(id, { level, geraet }), linie: id })
  const l = [k('UEB-000001', 2), k('UEB-000002', 4), k('UEB-000003', 2, 'kurzhanteln'), k('UEB-000004', 3)]
  assert.deepEqual(C.neuOrdnen(l, { ziel: 2, last: true }).map(x => x.u.id), ['UEB-000003', 'UEB-000001', 'UEB-000004', 'UEB-000002'])
  assert.equal(C.neuOrdnen(l, { ziel: 2 })[0].u.id, 'UEB-000001')
  assert.equal(C.neuOrdnen(l, { ziel: 2, last: true, getauscht: new Map([['UEB-000003', 1]]) })[0].u.id, 'UEB-000001')
})

test('Stammübung: läuft weiter, bis sie acht bestätigte Termine hat, dann kommt die nächste', () => {
  const a = uebung('UEB-000011', { grund_id: 'GRU-001', primaer: ['quadrizeps'] }), b = uebung('UEB-000012', { grund_id: 'GRU-002', primaer: ['quadrizeps'] })
  const mal = (n) => tage(n).map((t, i) => ein('e' + i, t, a, i ? REG() : LEICHT))
  const r = plan([a, b], { minuten: 12, einheiten: mal(4) })
  assert.deepEqual(ids(r), ['UEB-000011']); assert.equal(r.einheit.uebungen[0].rolle, 'stamm'); assert.deepEqual(r.einheit.uebungen[0].stamm, { n: 5, bis: 8 }, 'vier bestätigt, heute der fünfte')
  const w = plan([a, b], { minuten: 12, einheiten: mal(8) })
  assert.deepEqual(ids(w), ['UEB-000012']); assert.equal(w.einheit.uebungen[0].rolle, 'neu'); assert.equal(w.einheit.uebungen[0].ersetzt, 'UEB-000011')
  // Ohne andere Übung bleibt es bei der abgeschlossenen, statt die Einheit leer zu lassen
  assert.deepEqual(ids(plan([a], { minuten: 12, einheiten: mal(8) })), ['UEB-000011'])
  // Vier Wochen ohne das Muster beenden den Abschnitt
  assert.equal(C.abschnittVon([{ tag: '2026-11-01', start: '2026-11-01T18:00:00Z', antwort: 'erledigt' }], '2026-12-16').aktiv, false)
  assert.deepEqual([C.stammPlaetze({ tage7: 1, tage14: 2 }), C.stammPlaetze({ tage7: 2 }), C.stammPlaetze({ tage14: 3 })], [1, 2, 2])
})

test('Muster ruht, wenn seine Übung noch Erholung braucht; montags und mittwochs zur gleichen Uhrzeit passt', () => {
  const a = uebung('UEB-000021', { grund_id: 'GRU-001', primaer: ['quadrizeps'] }), b = uebung('UEB-000022', { grund_id: 'GRU-002', primaer: ['quadrizeps'] }), z = uebung('UEB-000023', { grund_id: 'GRU-027' })
  const gestern = [ein('g', '2026-12-15T18:00:00+01:00', a, REG())]
  assert.deepEqual(ids(plan([a, b, z], { einheiten: gestern })), ['UEB-000023'], 'keine andere Beinübung am Tag nach der Beinarbeit, auch nicht zum Kennenlernen')
  // Ende Montag 18:30, Mittwoch 18:00 sind 47,5 h: vier Stunden Spielraum für die Uhrzeit
  assert.ok(ids(plan([a, b, z], { einheiten: [ein('m', '2026-12-14T18:00:00+01:00', a, REG())] })).includes('UEB-000021'))
  assert.ok(!ids(plan([a, b, z], { einheiten: [ein('m', '2026-12-14T23:30:00+01:00', a, REG())] })).includes('UEB-000021'))
})

test('Vorgabe: Wechsel in die normale Stufe vorgewählt, nicht am selben Tag und nicht nach Ablehnung', () => {
  const a = uebung('UEB-000031')
  const b = block(plan([a], { einheiten: [ein('a', '2026-12-13T18:00:00+01:00', a, LEICHT)] }), a.id)
  assert.equal(b.angebot_art, 'stufe'); assert.equal(b.angebot_vorgewaehlt, true); assert.deepEqual(b.angebot, [8, 8]); assert.equal(b.soll.stufe, 'leicht')
  const heute = block(plan([a], { einheiten: [ein('a', '2026-12-16T08:00:00+01:00', a, LEICHT)] }), a.id)
  assert.ok(!heute?.angebot)
  const nein = ein('a', '2026-12-13T18:00:00+01:00', a, LEICHT, 'erledigt', { angebot: { von: [5], zu: [8, 8], angenommen: false, art: 'stufe' } })
  assert.ok(!block(plan([a], { einheiten: [nein] }), a.id).angebot)
})

test('Schritt: eine Wiederholung oder das nächste Gewicht zur Wahl, am oberen Ende nur noch das Gewicht', () => {
  const a = uebung('UEB-000041', { geraet: 'kurzhanteln' })
  const mal = (w) => tage(2).map((t, i) => ein('e' + i, t, a, REG(w), 'zu_einfach', { kg: 12 }))
  const b = block(plan([a], { einheiten: mal(8) }), a.id)
  assert.equal(b.angebot_art, 'schritt'); assert.deepEqual(b.angebot, [9, 8]); assert.ok(!b.angebot_vorgewaehlt, 'freiwillig')
  assert.equal(b.alternativ.angebot_art, 'last'); assert.equal(b.alternativ.angebot_soll.last_ab, 12); assert.equal(b.alternativ.angebot_soll.last_kg, undefined)
  assert.equal(b.zuletzt_kg, 12); assert.equal(b.soll.last_kg, 12)
  const oben = block(plan([a], { einheiten: mal(12) }), a.id)
  assert.equal(oben.angebot_art, 'last'); assert.deepEqual(oben.angebot, [8, 8], 'Wiederholungen wieder am unteren Ende'); assert.equal(oben.alternativ, undefined)
  // Ohne verstellbares Gewicht gibt es am oberen Ende keinen Schritt mehr: Zeit für eine schwerere Übung
  const k = uebung('UEB-000042', { grund_id: 'GRU-001', primaer: ['quadrizeps'], level: 2 }), s = uebung('UEB-000043', { grund_id: 'GRU-002', primaer: ['quadrizeps'], level: 3 })
  assert.deepEqual(ids(plan([k, s], { minuten: 12, einheiten: tage(2).map((t, i) => ein('k' + i, t, k, REG(12), 'zu_einfach')) })), ['UEB-000043'])
})

test('Schritt: nach vier gleichen bestätigten Terminen auch ohne „Zu einfach“; nach „Zu schwer“ beginnt die Zählung neu', () => {
  const a = uebung('UEB-000051')
  const e = (n, letzte = 'erledigt') => tage(n).map((t, i) => ein('e' + i, t, a, REG(), i === n - 1 ? letzte : 'erledigt'))
  assert.ok(!block(plan([a], { minuten: 12, einheiten: e(3) }), a.id).angebot)
  assert.deepEqual(block(plan([a], { minuten: 12, einheiten: e(4) }), a.id).angebot, [9, 8])
  assert.equal(block(plan([a], { einheiten: e(4, 'zu_schwer') }), a.id).soll.stufe, 'leicht')
  // Zwei und drei Sätze derselben Vorgabe zählen als dieselbe Reihe (der dritte Satz hängt nur an der Zeit)
  const gemischt = tage(4).map((t, i) => ein('e' + i, t, a, REG(8, i % 2 ? 3 : 2)))
  assert.deepEqual(C.stand(gemischt.map(x => ({ tag: x.begonnen_am.slice(0, 10), start: x.begonnen_am, soll: x.uebungen[0].soll, antwort: 'erledigt' }))).oft, true)
})

test('Dritter Satz: nur wenn nach der Auswahl Zeit bleibt, zuerst vorgewählt, danach selbstverständlich', () => {
  const a = uebung('UEB-000061')
  const e = (n, soll = REG()) => tage(n).map((t, i) => ein('e' + i, t, a, i === n - 1 ? soll : REG()))
  assert.ok(!block(plan([a], { minuten: 45, einheiten: e(3) }), a.id).angebot, 'erst nach vier bestätigten Terminen')
  const lang = block(plan([a], { minuten: 45, profil: { bouldern: false, erfahrung: 'regelmaessig' }, einheiten: e(3) }), a.id)
  assert.equal(lang.angebot_art, 'satz'); assert.equal(lang.angebot_vorgewaehlt, true); assert.deepEqual(lang.angebot, [8, 8, 8])
  const schon = block(plan([a], { minuten: 45, profil: { bouldern: false, erfahrung: 'regelmaessig' }, einheiten: e(3, REG(8, 3)) }), a.id)
  assert.equal(schon.soll.saetze, 3); assert.ok(!schon.angebot)
  const kurz = block(plan([a], { minuten: 11, profil: { bouldern: false, erfahrung: 'regelmaessig' }, einheiten: e(3, REG(8, 3)) }), a.id)
  assert.equal(kurz.soll.saetze, 2, 'bei wenig Zeit wieder zwei Sätze')
})

test('Finger und Griffbrett: nie eine vorgewählte Steigerung; Dehnen ohne Schritte', () => {
  const f = uebung('UEB-000071', { primaer: ['fingerbeuger_tief'], pr: { auflagen: ['A-FINGER'] } })
  const p = { bouldern: true, erfahrung: 'erfahren', geburtsjahr: 1990, auflagen: ['A-FINGER'] }
  for (const n of [1, 3]) {
    const b = block(plan([f], { profil: p, ziele: [ziel('bouldern')], einheiten: tage(n, '2026-12-10').map((t, i) => ein('e' + i, t, f, LEICHT)) }), f.id)
    assert.ok(!b?.angebot, `nach ${n} Terminen kein Angebot`)
  }
  const jung = plan([f], { profil: { ...p, geburtsjahr: 2010 }, ziele: [ziel('bouldern')] })
  assert.deepEqual([jung.art, jung.ausgeschlossen.alter?.anzahl], ['KEIN_BAUSTEIN', 1], JSON.stringify(jung.ausgeschlossen) + ' unter 18 keine Fingerarbeit')
})

test('Ergänzung: Neues beginnt nur, wenn dafür ein Platz frei ist', () => {
  const kern = uebung('UEB-000081', { grund_id: 'GRU-001', primaer: ['quadrizeps'] })
  const arm = uebung('UEB-000082', { grund_id: 'GRU-036', primaer: ['bizeps'] }), wade = uebung('UEB-000083', { grund_id: 'GRU-012', primaer: ['waden'] })
  const armLaeuft = [ein('a', '2026-12-13T18:00:00+01:00', arm, LEICHT)]
  assert.deepEqual(ids(plan([kern, arm, wade], { minuten: 30, einheiten: armLaeuft })).sort(), ['UEB-000081', 'UEB-000082'], 'bei 30 Minuten läuft eine Ergänzung zurzeit')
  assert.ok(ids(plan([kern, arm, wade], { minuten: 45, einheiten: armLaeuft })).includes('UEB-000083'))
})

test('Alles braucht Erholung: statt nichts eine ruhige Einheit mit Beweglichkeit', () => {
  const a = uebung('UEB-000091', { grund_id: 'GRU-001', primaer: ['quadrizeps'] })
  const m = uebung('UEB-000092', { grund_id: 'GRU-086', art: 'Beweglichkeit', primaer: ['beinbeuger'], pr: { klasse: 'leicht' } })
  const gestern = [ein('g', '2026-12-15T18:00:00+01:00', a, REG())]
  const r = plan([a, m], { einheiten: gestern })
  assert.equal(r.art, 'VORSCHLAG'); assert.equal(r.erholung, true); assert.equal(r.grund.schluessel, 'coach.grund.erholung'); assert.deepEqual(ids(r), ['UEB-000092']); assert.equal(r.ziel.art, 'kraft')
  assert.equal(plan([a], { einheiten: gestern }).art, 'KEIN_BAUSTEIN')
  assert.equal(plan([a, m], { einheiten: [] }).erholung, undefined)
})

test('Heute lieber ruhig oder dreimal „Zu schwer“ in einer Woche: keine freiwilligen Schritte', () => {
  const a = uebung('UEB-000101')
  const e = tage(2).map((t, i) => ein('e' + i, t, a, REG(), 'zu_einfach'))
  assert.ok(block(plan([a], { einheiten: e }), a.id).angebot)
  assert.ok(!block(plan([a], { einheiten: e, heute: { ruhig: true } }), a.id).angebot)
  const b = uebung('UEB-000102', { grund_id: 'GRU-001', primaer: ['quadrizeps'] })
  const schwer = ['2026-12-10', '2026-12-12', '2026-12-13'].map((t, i) => ein('s' + i, t + 'T18:00:00+01:00', b, LEICHT, 'zu_schwer'))
  const r = plan([a, b], { einheiten: [...schwer, ...e].sort((x, y) => (x.begonnen_am < y.begonnen_am ? -1 : 1)) })
  assert.ok(!block(r, a.id)?.angebot); assert.ok(r.hinweise.some(h => h.schluessel === 'coach.hinweis.ruhige_woche'))
})

test('Ausdauer: fünf Minuten zum Kennenlernen, dann in Schritten von fünf Minuten', () => {
  const dosierung = { messgroesse: 'dauer_min', je_seite: false, einstieg: 'leicht', stufen: { leicht: { saetze: [1, 1], bereich: [5, 10], pause_s: null }, regulaer: { saetze: [1, 1], bereich: [15, 30], pause_s: null }, hoch: null } }
  const a = uebung('UEB-000111', { grund_id: 'GRU-071', art: 'Ausdauer', primaer: ['quadrizeps'], pr: { klasse: 'leicht', dosierung } })
  a.coach.arbeit = 'ausdauer'; a.coach.art = 'ausdauer'
  const min = (m) => ({ stufe: 'leicht', saetze: 1, dauer_s: m * 60 })
  const z = { ziele: [ziel('ausdauer')], minuten: 45 }
  assert.equal(block(plan([a], z), a.id).soll.dauer_s, 300)
  const b = block(plan([a], { ...z, einheiten: [ein('e', '2026-12-14T18:00:00+01:00', a, min(5))] }), a.id)
  assert.equal(b.soll.dauer_s, 300); assert.equal(b.angebot_soll.dauer_s, 600); assert.equal(b.angebot_vorgewaehlt, true)
})

test('Ziele ohne Körperbereich und Ausdauer ohne Gerät enden nicht in einer Sackgasse', () => {
  const k = uebung('UEB-000095', { grund_id: 'GRU-001', primaer: ['quadrizeps'] })
  for (const art of ['schwaeche', 'eigenes']) {
    const r = plan([k], { ziele: [ziel(art)] })
    assert.equal(r.art, 'VORSCHLAG'); assert.ok(r.hinweise.some(h => h.schluessel === 'coach.hinweis.ziel_ohne_bereich'))
    assert.equal(r.ziel.art, art, 'das Ziel selbst bleibt, wie es ist')
    assert.equal(plan([k], { ziele: [ziel(art, 1, { fokus: ['bizeps'] })] }).art, 'KEIN_BAUSTEIN', 'mit Körperbereich zählt nur der')
  }
  const a = plan([k], { ziele: [ziel('ausdauer')] })
  assert.equal(a.art, 'VORSCHLAG', 'Kraft füllt die Zeit'); assert.ok(a.hinweise.some(h => h.schluessel === 'coach.hinweis.ausdauer_ohne_geraet'))
})

test('Der genannte Grund ist der maßgebliche: Zeit und Erholung vor den vielen offenen Auflagen', () => {
  const k = uebung('UEB-000096'), auflagen = Array.from({ length: 5 }, (_, i) => uebung('UEB-00010' + i, { pr: { pruefung: 'GEPRUEFT_MIT_AUFLAGE', auflagen: ['A-ABLAGE'] } }))
  const grund = (mehr) => { const r = plan([k, ...auflagen], mehr); return [r.art, r.grund.werte.haeufigster] }
  assert.deepEqual(grund({ minuten: 5 }), ['KEIN_BAUSTEIN', 'zeit'])
  const gestern = [ein('g', '2026-12-15T18:00:00+01:00', k, REG())]
  assert.deepEqual(grund({ einheiten: gestern }), ['KEIN_BAUSTEIN', 'bereich'])
  assert.deepEqual(plan(auflagen).grund.werte.haeufigster, 'auflage', 'sonst sind es die Auflagen')
})

test('Eingetragene Sätze gehen dem Plan vor: weniger, mehr, je Seite, ohne Eintrag', () => {
  const u = uebung('UEB-000091'), c = u.coach
  const R = { stufe: 'regulaer', saetze: 2, wiederholungen: 8, pause_s: 120 }
  const satz = (nr, wiederholungen, dauer_s = null) => ({ nr, wiederholungen, dauer_s })
  assert.deepEqual(C.gemachtesSoll(R, [], c), R, 'nichts eingetragen: „Erledigt“ bestätigt den Plan')
  assert.deepEqual(C.gemachtesSoll(R, [satz(1, 8), satz(2, 8)], c), R)
  const mehr = C.gemachtesSoll(R, [satz(1, 10), satz(2, 9)], c)
  assert.deepEqual([mehr.stufe, mehr.saetze, mehr.wdh_saetze], ['regulaer', 2, [10, 9]])
  assert.deepEqual(C.gemachtesSoll(R, [satz(1, 40), satz(2, 40)], c).wiederholungen, c.dosierung.stufen.regulaer.bereich[1], 'höchstens das obere Ende der Stufe')
  assert.deepEqual(C.gemachtesSoll(R, [satz(1, 10), satz(1, 9), satz(2, 9), satz(2, 9)], c).wiederholungen, 9, 'je Seite zählt die schwächere')
  const unter = C.gemachtesSoll(R, [satz(1, c.dosierung.stufen.regulaer.bereich[0] - 1)], c)
  assert.equal(unter.stufe, 'leicht', 'unter dem Bereich der normalen Stufe war es eine leichte Ausführung')
  const L = { stufe: 'leicht', saetze: 1, wiederholungen: 5 }
  assert.equal(C.gemachtesSoll(L, [satz(1, 10), satz(2, 10)], c).stufe, 'regulaer', 'leicht geplant, normal gemacht')
  assert.deepEqual([C.belastungsstufe(L, [satz(1, 10), satz(2, 10)], c), C.belastungsstufe(R, [satz(1, 5)], c), C.belastungsstufe({}, [], c), C.belastungsstufe({}, [satz(1, 5)], c)],
    ['regulaer', 'regulaer', 'regulaer', 'leicht'], 'für die Erholung nie weniger als geplant')
})

// Übungen mit einer Dosierung, die Katalog 1.36 geändert hat; Einheiten davor tragen den Katalogstand 1.34
const stufeAus = (saetze, bereich, pause_s) => ({ saetze, bereich, pause_s })
const geaendert = (id, dosierung) => { const u = uebung(id); return { ...u, coach: { ...u.coach, seitenweise: dosierung.je_seite, dosierung, dosierung_seit: '1.36' } } }
const WENIG = { messgroesse: 'wiederholungen', je_seite: false, stufen: { leicht: stufeAus([1, 1], [2, 3], 120), regulaer: stufeAus([2, 3], [3, 5], 120), hoch: null } }
const ZEIT = { messgroesse: 'haltezeit_s', je_seite: false, stufen: { leicht: stufeAus([1, 2], [15, 20], 60), regulaer: stufeAus([2, 3], [20, 40], 90), hoch: null } }
const nach = (u, soll, antwort = 'erledigt', mehr = {}, stand = '1.34') => [{ ...ein('e1', '2026-12-10T18:00:00+01:00', u, soll, antwort, mehr), katalogstand: stand }]

test('Neue Dosierung im Katalog: frühere Termine zählen mit heutiger Obergrenze, Stufe, Pause, Seite und Messgröße', () => {
  const a = geaendert('UEB-000093', WENIG), b = geaendert('UEB-000094', ZEIT)
  // Der Vorschlag und die Vorgabe für Direktstart, Hinzufügen und Tauschen sind dieselbe
  const naechste = (u, ...x) => {
    const einheiten = nach(u, ...x), v = plan([u], { einheiten }).einheit?.uebungen[0], d = plan([u], { einheiten, pruefen: [u.id] }).vorgaben[u.id]
    // (den dritten Satz ergänzt nur der Vorschlag, wenn die Zeit reicht)
    if (v) assert.deepEqual({ ...d.soll, saetze: v.soll.saetze }, v.soll, 'Direktstart wie Vorschlag')
    return v?.soll
  }
  assert.deepEqual(naechste(a, { stufe: 'regulaer', saetze: 2, wiederholungen: 10, pause_s: 60, seitenweise: true }), { stufe: 'regulaer', saetze: 2, wiederholungen: 5, pause_s: 120 }, 'höchstens die neue Obergrenze')
  assert.deepEqual(naechste(a, { stufe: 'regulaer', saetze: 2, wiederholungen: 4, pause_s: 60, seitenweise: true }), { stufe: 'regulaer', saetze: 2, wiederholungen: 4, pause_s: 120 }, 'passt die Menge, bleibt nur sie')
  assert.deepEqual(naechste(a, { stufe: 'hoch', saetze: 3, wiederholungen: 6, pause_s: 180 }), { stufe: 'regulaer', saetze: 2, wiederholungen: 5, pause_s: 120 }, 'Stufe hoch entfallen; den dritten Satz belegt erst die heutige Dosierung')
  assert.deepEqual(naechste(a, { saetze: 2, wiederholungen: 8 }), { stufe: 'regulaer', saetze: 2, wiederholungen: 5, pause_s: 120 }, 'ohne Angabe der Stufe')
  assert.deepEqual(naechste(b, { stufe: 'regulaer', saetze: 2, wiederholungen: 12, pause_s: 90, seitenweise: true }), { stufe: 'regulaer', saetze: 2, dauer_s: 20, pause_s: 90 }, 'aus 12 Wiederholungen wird keine Zahl von Sekunden')
  assert.deepEqual(naechste(b, { stufe: 'leicht', saetze: 1, wiederholungen: 8 }), { stufe: 'leicht', saetze: 1, dauer_s: 15 })
  assert.deepEqual(naechste(b, { saetze: 2, wiederholungen: 15, seitenweise: true }), { stufe: 'regulaer', saetze: 2, dauer_s: 20, pause_s: 90 })
  assert.deepEqual(naechste(b, { stufe: 'leicht', saetze: 1, wiederholungen: 8 }, null), { stufe: 'leicht', saetze: 1, dauer_s: 15 }, 'Abbruch ohne Antwort')
  // War schon die leichte Stufe der alten Dosierung zu schwer, kommt die kleinere von heute, statt dass die Übung wochenlang fehlt
  assert.deepEqual(naechste(a, { stufe: 'leicht', saetze: 1, wiederholungen: 6 }, 'zu_schwer'), { stufe: 'leicht', saetze: 1, wiederholungen: 2 })
  assert.equal(naechste(a, { stufe: 'leicht', saetze: 1, wiederholungen: 2 }, 'zu_schwer', {}, '1.36'), undefined, 'in der heutigen gilt das wie bisher')
  // … aber nur, wenn die heutige kleiner ist; in Sekunden lässt sich das nicht sagen
  assert.equal(naechste(a, { stufe: 'leicht', saetze: 1, wiederholungen: 2 }, 'zu_schwer'), undefined)
  assert.equal(naechste(b, { stufe: 'leicht', saetze: 1, wiederholungen: 5 }, 'zu_schwer'), undefined)
  // Kleiner ist auch dieselbe Zahl mit weniger Sätzen
  const einmal = geaendert('UEB-000105', { ...ZEIT, stufen: { ...ZEIT.stufen, leicht: stufeAus([1, 1], [15, 20], 15) } })
  assert.deepEqual(naechste(einmal, { stufe: 'leicht', saetze: 2, dauer_s: 15 }, 'zu_schwer'), { stufe: 'leicht', saetze: 1, dauer_s: 15 })
  // Weniger geschafft als geplant: kein Beleg für die normale Stufe in Sekunden
  const wenig = naechste(b, { stufe: 'regulaer', saetze: 2, wiederholungen: 12, pause_s: 90 }, 'erledigt', { saetze: 2, eingetragen: [{ nr: 1, wiederholungen: 5 }, { nr: 2, wiederholungen: 4 }] })
  assert.deepEqual([wenig.saetze, wenig.dauer_s], [1, 15])
  // Gibt es die Stufe nicht mehr, gilt auch bei einer Kopie im heutigen Stand die normale
  assert.deepEqual(naechste(a, { stufe: 'hoch', saetze: 3, wiederholungen: 6, pause_s: 180 }, 'erledigt', {}, '1.36'), { stufe: 'regulaer', saetze: 3, wiederholungen: 5, pause_s: 120 })
})

test('Schritte zählen ab der heutigen Dosierung: umgerechnete Termine sind kein zweimal „Zu einfach“', () => {
  const b = geaendert('UEB-000094', ZEIT), zuEinfach = (stand, soll) => [1, 2].map(i => ({ ...ein('z' + i, `2026-12-${8 + i * 2}T18:00:00+01:00`, b, soll, 'zu_einfach'), katalogstand: stand }))
  const alt = { stufe: 'regulaer', saetze: 2, wiederholungen: 12, pause_s: 90 }, neu = { stufe: 'regulaer', saetze: 2, dauer_s: 20, pause_s: 90 }
  assert.equal(plan([b], { einheiten: zuEinfach('1.34', alt) }).einheit.uebungen[0].angebot_soll, undefined)
  assert.equal(plan([b], { einheiten: zuEinfach('1.36', neu) }).einheit.uebungen[0].angebot_soll.dauer_s, 22)
})

test('Nachgetragenes in einer anderen Messgröße gibt eine Vorgabe mit Zahlen, eine eigene Vorgabe der Person bleibt', () => {
  const b = geaendert('UEB-000094', ZEIT), saetze = (n, w) => ({ saetze: n, eingetragen: Array.from({ length: n }, (_, i) => ({ nr: i + 1, wiederholungen: w, dauer_s: null })) })
  for (const stand of [null, '1.34', '1.36']) {
    assert.deepEqual(plan([b], { einheiten: nach(b, {}, 'erledigt', saetze(2, 15), stand) }).einheit.uebungen[0].soll, { stufe: 'regulaer', saetze: 2, dauer_s: 20, pause_s: 90 }, String(stand))
    assert.deepEqual(plan([b], { einheiten: nach(b, {}, 'erledigt', saetze(1, 15), stand) }).einheit.uebungen[0].soll, { stufe: 'leicht', saetze: 1, dauer_s: 15 }, String(stand))
  }
  // Dosierung unverändert (Einheit im selben oder neueren Stand): eigene Messgröße, Pause und Seite der Vorlage bleiben, ohne Schritte darüber hinaus
  const u = geaendert('UEB-000093', WENIG), eigen = { stufe: 'regulaer', saetze: 3, dauer_s: 40, pause_s: 20 }
  const einheiten = [1, 2, 3, 4].map(i => ({ ...ein('v' + i, `2026-12-0${i * 2}T18:00:00+01:00`, u, eigen, 'zu_einfach'), katalogstand: '1.36' }))
  const v = plan([u], { einheiten, pruefen: [u.id] }).vorgaben[u.id]
  assert.deepEqual([v.soll.dauer_s, v.soll.pause_s, v.angebot ?? null], [40, 20, null])
  // Aus 20 Sekunden als Untergrenze werden keine 20 Wiederholungen
  const w = plan([b], { einheiten: nach(b, { stufe: 'leicht', saetze: 2, wiederholungen: 5, pause_s: 60 }, 'erledigt', {}, '1.36') }).einheit.uebungen[0]
  assert.deepEqual([w.soll.wiederholungen, w.angebot_soll.wiederholungen, w.angebot_soll.dauer_s], [5, undefined, 20])
  assert.equal(plan([u], { einheiten: nach(u, { stufe: 'regulaer', saetze: 2, wiederholungen: 4, pause_s: 60, seitenweise: true }, 'erledigt', {}, '1.36'), pruefen: [u.id] }).vorgaben[u.id].soll.seitenweise, true)
})

// Von Sekunden auf gezählte Lösungen je Seite, schon leicht mit zwei Sätzen (Fersenlösen im Handstand, Katalog 1.39)
const LOESUNGEN = { messgroesse: 'wiederholungen', je_seite: true, stufen: { leicht: stufeAus([2, 2], [2, 2], 90), regulaer: stufeAus([2, 3], [3, 3], 120), hoch: null } }

test('Neue Messgröße: nie mit mehr Sätzen als damals, erst die leichte Stufe vollständig, dann die normale', () => {
  const u = geaendert('UEB-000095', LOESUNGEN), kennen = { stufe: 'leicht', saetze: 1, dauer_s: 5, seitenweise: true }
  for (const antwort of ['erledigt', 'zu_einfach']) {
    const b = plan([u], { einheiten: nach(u, kennen, antwort) }).einheit.uebungen[0]
    assert.deepEqual([b.soll.stufe, b.soll.saetze, b.soll.wiederholungen], ['leicht', 1, 2], antwort)
    assert.deepEqual([b.angebot_soll.stufe, b.angebot_soll.saetze, b.angebot_soll.wiederholungen], ['leicht', 2, 2], antwort)
  }
  assert.equal(plan([u], { einheiten: nach(u, kennen, 'zu_schwer'), pruefen: [u.id] }).vorgaben[u.id].soll.saetze, 1, 'nach „Zu schwer“ nicht mehr Sätze')
  const ganz = plan([u], { einheiten: nach(u, { stufe: 'regulaer', saetze: 3, dauer_s: 8, pause_s: 120, seitenweise: true }) }).einheit.uebungen[0].soll
  assert.deepEqual([ganz.stufe, ganz.saetze, ganz.wiederholungen, ganz.seitenweise], ['regulaer', 2, 3, true])
})

test('Feste Zahl einer Methode: Wiederholungen aus der alten Dosierung zählen nicht, nur die Stufe', () => {
  const D = { messgroesse: 'wiederholungen', je_seite: false, stufen: { leicht: stufeAus([1, 1], [14, 14], 90), regulaer: stufeAus([1, 2], [21, 21], 120), hoch: null } }, u = geaendert('UEB-000098', D)
  const naechste = (soll, antwort = 'erledigt', mehr = {}, stand = '1.34') => plan([u], { einheiten: nach(u, soll, antwort, mehr, stand), pruefen: [u.id] }).vorgaben[u.id].soll
  assert.deepEqual(naechste({ stufe: 'leicht', saetze: 1, wiederholungen: 8 }), { stufe: 'leicht', saetze: 1, wiederholungen: 14 })
  for (const [soll, saetze] of [[{ stufe: 'regulaer', saetze: 2, wiederholungen: 10, pause_s: 90 }, 1], [{ stufe: 'hoch', saetze: 3, wiederholungen: 12, pause_s: 120 }, 1]]) {
    const y = naechste(soll); assert.deepEqual([y.stufe, y.saetze, y.wiederholungen], ['regulaer', saetze, 21], JSON.stringify(soll))
  }
  const wenig = naechste({ stufe: 'regulaer', saetze: 2, wiederholungen: 10, pause_s: 90 }, 'erledigt', { saetze: 2, eingetragen: [{ nr: 1, wiederholungen: 6 }, { nr: 2, wiederholungen: 6 }] })
  assert.deepEqual([wenig.saetze, wenig.wiederholungen], [1, 14], 'weniger geschafft als geplant')
  assert.equal(naechste({ stufe: 'regulaer', saetze: 1, wiederholungen: 21 }, 'erledigt', { saetze: 1, eingetragen: [{ nr: 1, wiederholungen: 18 }] }, '1.36').wiederholungen, 18, 'in der heutigen zählt das Geschaffte')
})

// Kurze Halte mit drei Mindestsätzen in der normalen Stufe (Streckstütz an den Ringen, Katalog 1.41)
const KURZ = { messgroesse: 'haltezeit_s', je_seite: false, stufen: { leicht: stufeAus([2, 3], [5, 8], 90), regulaer: stufeAus([3, 4], [10, 15], 120), hoch: null } }
const METHODE = { messgroesse: 'wiederholungen', je_seite: false, stufen: { leicht: stufeAus([1, 1], [14, 14], 90), regulaer: stufeAus([1, 2], [21, 21], 120), hoch: null } }

test('Verlangt die normale Stufe heute mehr Sätze, bleibt ein damals normaler Termin normal, mit und ohne eingetragene Sätze', () => {
  const u = geaendert('UEB-000099', KURZ), R = { stufe: 'regulaer', saetze: 2, dauer_s: 15, pause_s: 90 }, zwei = { saetze: 2, eingetragen: [1, 2].map(nr => ({ nr, dauer_s: 15, wiederholungen: null })) }
  for (const mehr of [{}, zwei]) assert.deepEqual(plan([u], { einheiten: nach(u, R, 'erledigt', mehr), pruefen: [u.id] }).vorgaben[u.id].soll, { stufe: 'regulaer', saetze: 2, dauer_s: 15, pause_s: 120 })
  // Leicht geplant bleibt leicht und bei der heutigen Obergrenze
  const l = plan([u], { einheiten: nach(u, { stufe: 'leicht', saetze: 1, dauer_s: 15 }, 'erledigt', { saetze: 1, eingetragen: [{ nr: 1, dauer_s: 15, wiederholungen: null }] }), pruefen: [u.id] }).vorgaben[u.id].soll
  assert.deepEqual([l.stufe, l.dauer_s], ['leicht', 8])
})

test('Auch der nächste Termin mit derselben Satzzahl bleibt normal; Dehnen bekommt die fehlenden Sätze gleich', () => {
  const u = geaendert('UEB-000099', KURZ), R = { stufe: 'regulaer', saetze: 2, dauer_s: 15, pause_s: 120 }, zwei = { saetze: 2, eingetragen: [1, 2].map(nr => ({ nr, dauer_s: 15, wiederholungen: null })) }
  const alt = tage(3).map((t, i) => ({ ...ein('a' + i, t, u, { ...R, pause_s: 90 }, 'erledigt', zwei), katalogstand: '1.34' })), neu = { ...ein('n', '2026-12-15T18:00:00+01:00', u, R, 'erledigt', zwei), katalogstand: '1.36' }
  const soll = (einheiten, x = u) => plan([x], { einheiten, pruefen: [x.id] }).vorgaben[x.id].soll
  assert.deepEqual([soll([...alt, neu]).stufe, soll([...alt, neu]).saetze, soll([...alt, neu]).dauer_s], ['regulaer', 2, 15])
  assert.equal(C.belastungsstufe(R, zwei.eingetragen, u.coach), 'regulaer')
  assert.equal(soll(nach(u, {}, 'erledigt', zwei)).stufe, 'regulaer', 'freies Training mit zwei normalen Sätzen'); assert.equal(soll(nach(u, {}, 'erledigt', { saetze: 1, eingetragen: zwei.eingetragen.slice(0, 1) })).stufe, 'leicht')
  // Wer in der heutigen Dosierung leicht plant, braucht weiter alle Sätze der normalen; unveränderte Übungen rechnen wie immer
  assert.equal(C.gemachtesSoll({ stufe: 'leicht', saetze: 2, dauer_s: 8 }, zwei.eingetragen, u.coach).stufe, 'leicht'); assert.equal(C.gemachtesSoll(R, zwei.eingetragen, { ...u.coach, dosierung_seit: null }).stufe, 'leicht')
  const d = { ...u, coach: { ...u.coach, arbeit: 'dehnen' } }, gedehnt = C.gemachtesSoll({ ...R, dauer_s: 20 }, [], d.coach, true)
  assert.deepEqual([gedehnt.stufe, gedehnt.saetze, gedehnt.dauer_s], ['regulaer', 3, 15])
})

test('Früher weniger als die heutige Untergrenze: dort beginnen, die normale Stufe ist beim nächsten Mal vorgewählt', () => {
  const D = { messgroesse: 'wiederholungen', je_seite: false, stufen: { leicht: stufeAus([1, 1], [8, 10], 60), regulaer: stufeAus([2, 3], [12, 20], 90), hoch: null } }, u = geaendert('UEB-000100', D)
  const b = plan([u], { einheiten: nach(u, { stufe: 'leicht', saetze: 1, wiederholungen: 5 }) }).einheit.uebungen[0]
  assert.deepEqual([b.soll.stufe, b.soll.saetze, b.soll.wiederholungen, b.angebot_soll.saetze, b.angebot_soll.wiederholungen, b.angebot_vorgewaehlt], ['leicht', 1, 8, 2, 12, true])
  const v = (soll, mehr) => plan([u], { einheiten: nach(u, soll, 'erledigt', mehr), pruefen: [u.id] }).vorgaben[u.id]
  const n = v({ stufe: 'regulaer', saetze: 2, wiederholungen: 8, pause_s: 120 }, { kg: 10 })
  assert.deepEqual([n.soll.stufe, n.soll.saetze, n.soll.wiederholungen, n.soll.last_kg, n.zuletzt_kg], ['regulaer', 2, 12, undefined, 10], 'mit mehr Wiederholungen ist das alte Gewicht nur ein Hinweis')
})

test('Ein abgelehnter Wechsel in die normale Stufe bleibt nach einem neuen Katalog abgelehnt, wenn es ihn noch genauso gibt', () => {
  const D = { ...WENIG, stufen: { leicht: stufeAus([1, 1], [5, 8], 60), regulaer: stufeAus([2, 3], [8, 12], 90), hoch: null } }, u = geaendert('UEB-000103', D), leicht = { stufe: 'leicht', saetze: 1, wiederholungen: 5 }
  const angebot = (zu, von = [5]) => plan([u], { einheiten: [...nach(u, leicht), { ...ein('e2', '2026-12-13T18:00:00+01:00', u, leicht, 'erledigt', { angebot: { von, zu, angenommen: false, art: 'stufe' } }), katalogstand: '1.34' }] }).einheit.uebungen[0].angebot_soll ?? null
  assert.equal(angebot([8, 8]), null, 'erst nach zwei neuen Rückmeldungen wieder'); assert.equal(angebot([10, 10])?.wiederholungen, 8, 'diesen Schritt gibt es so nicht mehr')
  // Damals von zwei leichten Sätzen aus, heute hat die leichte Stufe einen: ein anderer Schritt
  assert.equal(angebot([8, 8], [5, 5])?.wiederholungen, 8)
})

test('Weniger geschafft und die Übung zählt heute anders: leicht beginnen, beim nächsten Mal ist die normale Stufe vorgewählt', () => {
  const u = geaendert('UEB-000100', WENIG), R = { stufe: 'regulaer', saetze: 2, dauer_s: 15, pause_s: 90 }
  const b = plan([u], { einheiten: nach(u, R, 'erledigt', { saetze: 2, eingetragen: [1, 2].map(nr => ({ nr, dauer_s: 14, wiederholungen: null })) }) }).einheit.uebungen[0]
  assert.deepEqual([b.soll.stufe, b.soll.saetze, b.soll.wiederholungen, b.angebot_soll.stufe, b.angebot_soll.saetze, b.angebot_soll.wiederholungen, b.angebot_vorgewaehlt], ['leicht', 1, 2, 'regulaer', 2, 3, true])
})

test('Feste Zahl einer Methode: Das alte Gewicht ist nur ein Hinweis, der zweite Satz bekommt seine Pause', () => {
  const u = geaendert('UEB-000101', METHODE), R = { stufe: 'regulaer', saetze: 2, wiederholungen: 10, pause_s: 90 }
  const v = plan([u], { einheiten: nach(u, R, 'erledigt', { kg: 20 }), pruefen: [u.id] }).vorgaben[u.id]
  assert.deepEqual([v.soll.wiederholungen, v.soll.last_kg, v.zuletzt_kg], [21, undefined, 20])
  const neu = tage(4).map((t, i) => ({ ...ein('m' + i, t, u, { stufe: 'regulaer', saetze: 1, wiederholungen: 21 }, 'erledigt', { kg: 15 }), katalogstand: '1.36' }))
  const b = plan([u], { einheiten: neu, minuten: 45, profil: { bouldern: false, erfahrung: 'regelmaessig' } }).einheit.uebungen[0], zwei = [b.soll, b.angebot_soll].find(x => x?.saetze === 2)
  assert.ok(zwei, 'zweiter Satz'); assert.deepEqual([zwei.wiederholungen, zwei.pause_s, zwei.last_kg], [21, 120, 15])
})

test('Freies Training mit einem Satz in anderer Messgröße: nie mit mehr Sätzen weiter', () => {
  const u = geaendert('UEB-000102', LOESUNGEN), einer = { saetze: 1, eingetragen: [{ nr: 1, dauer_s: 5, wiederholungen: null }] }
  for (const antwort of ['erledigt', 'zu_schwer']) assert.equal(plan([u], { einheiten: nach(u, {}, antwort, einer), pruefen: [u.id] }).vorgaben[u.id].soll.saetze, 1, antwort)
})

test('Ein Schritt aus der alten Dosierung sperrt den heutigen nicht, in der Liste wie beim Coach', () => {
  const D = { ...WENIG, stufen: { leicht: stufeAus([1, 1], [5, 6], 60), regulaer: stufeAus([2, 3], [6, 10], 90), hoch: null } }, u = geaendert('UEB-000103', D)
  const leicht = { stufe: 'leicht', saetze: 1, wiederholungen: 8 }, normal = { stufe: 'regulaer', saetze: 2, wiederholungen: 12, pause_s: 90 }, schritt = { von: [8], zu: [12, 12], angenommen: true, art: 'stufe' }
  const alt = [['2026-11-10', leicht, 'erledigt'], ['2026-11-13', normal, 'zu_schwer', schritt], ['2026-11-16', leicht, 'erledigt'], ['2026-11-19', leicht, 'erledigt'], ['2026-11-22', normal, 'zu_schwer', schritt], ['2026-12-04', leicht, 'erledigt'], ['2026-12-08', leicht, 'erledigt']]
    .map(([tag, soll, antwort, angebot = null], i) => ({ ...ein('s' + i, tag + 'T18:00:00+01:00', u, soll, antwort, { angebot }), katalogstand: '1.34' }))
  const b = plan([u], { einheiten: alt }).einheit.uebungen[0], liste = (stand) => zurueckgestellte({ einheiten: alt.map(e => ({ ...e, katalogstand: stand })), zustand: C.zustandAusZeilen([]), zone: ZONE, katalog: new Map([[u.id, u]]) }).map(x => x.gesperrt)
  assert.deepEqual([b.angebot_soll.stufe, b.angebot_soll.wiederholungen], ['regulaer', 6]); assert.deepEqual(liste('1.34'), []); assert.deepEqual(liste('1.36'), [1], 'in derselben Dosierung bleibt er gesperrt')
})

test('Aus einer alten Coach-Einheit gespeichert: Die eigene Einheit zieht den Coach nicht in die alte Messgröße zurück', () => {
  const u = geaendert('UEB-000106', WENIG), alt = { stufe: 'regulaer', saetze: 2, dauer_s: 20, pause_s: 90 }
  const naechste = (soll) => plan([u], { einheiten: [{ ...nach(u, soll, 'erledigt', {}, '1.36')[0], quelle: 'vorlage' }], pruefen: [u.id] }).vorgaben[u.id].soll
  assert.deepEqual([naechste(alt).wiederholungen, naechste(alt).dauer_s], [3, undefined])
  assert.equal(naechste({ ...alt, stufe: 'leicht' }).dauer_s, 20, 'im Editor selbst auf Zeit gestellt: bleibt so')
})

test('„Warum diese Einheit?“ sagt es, wenn der Katalog die Übung seit dem letzten Termin umgestellt hat', () => {
  const u = geaendert('UEB-000107', WENIG), grund = (soll, stand) => { const b = plan([u], { einheiten: nach(u, soll, 'erledigt', {}, stand) }).einheit.uebungen[0]; return [b.art, b.ursache ?? null] }
  assert.deepEqual(grund({ stufe: 'regulaer', saetze: 2, wiederholungen: 10, pause_s: 60 }, '1.34'), ['vertraut', 'umgestellt'])
  assert.deepEqual(grund({ stufe: 'regulaer', saetze: 2, wiederholungen: 4, pause_s: 120 }, '1.34'), ['vertraut', null], 'dieselbe Zahl braucht keine Erklärung')
  assert.deepEqual(grund({ stufe: 'regulaer', saetze: 2, wiederholungen: 4, pause_s: 120 }, '1.36'), ['vertraut', null])
})

test('Beginnt die normale Stufe dort, wo man steht, fragt niemand nach einem Schritt', () => {
  const D = { ...ZEIT, stufen: { leicht: stufeAus([2, 2], [10, 15], 15), regulaer: stufeAus([2, 3], [15, 20], 20), hoch: null } }, u = geaendert('UEB-000104', D)
  const v = plan([u], { einheiten: nach(u, { stufe: 'leicht', saetze: 2, dauer_s: 15, pause_s: 15 }, 'erledigt', {}, '1.36'), pruefen: [u.id] }).vorgaben[u.id]
  assert.deepEqual([v.soll, v.angebot ?? null], [{ stufe: 'regulaer', saetze: 2, dauer_s: 15, pause_s: 20 }, null])
})

test('Erholung: Eine leichte Einheit aus der alten Dosierung bleibt leicht, mehr als geplant zählt weiter', () => {
  const satz = (nr, x) => ({ nr, ...x }), a = geaendert('UEB-000093', WENIG).coach, u = geaendert('UEB-000095', LOESUNGEN).coach
  const wdh = { stufe: 'leicht', saetze: 1, wiederholungen: 8 }, zeit = { stufe: 'leicht', saetze: 2, dauer_s: 5, seitenweise: true }
  assert.deepEqual([C.belastungsstufe(wdh, [satz(1, { wiederholungen: 8 })], a, true), C.belastungsstufe(wdh, [satz(1, { wiederholungen: 8 })], a)], ['leicht', 'regulaer'])
  assert.deepEqual([C.belastungsstufe(zeit, [], u, true), C.belastungsstufe(zeit, [satz(1, { dauer_s: 5 }), satz(2, { dauer_s: 5 })], u, true)], ['leicht', 'leicht'])
  assert.equal(C.belastungsstufe(wdh, [satz(1, { wiederholungen: 12 }), satz(2, { wiederholungen: 12 })], a, true), 'regulaer', 'mehr gemacht als geplant')
  assert.equal(C.belastungsstufe({ ...wdh, stufe: 'hoch' }, [], a, true), 'hoch')
  // Der Editor trägt eigene Einheiten als leicht ein: Mit mehr Sätzen, als die leichte Stufe hat, zählen die Zahlen
  assert.equal(C.belastungsstufe({ stufe: 'leicht', saetze: 3, wiederholungen: 12 }, [1, 2, 3].map(nr => satz(nr, { wiederholungen: 12 })), a, true), 'regulaer')
  // Zählte die Übung damals Sekunden, gehörten zwei Sätze zur leichten Stufe; doppelt so lange gehalten wie geplant ist mindestens normal
  const halten = { stufe: 'leicht', saetze: 2, dauer_s: 10 }
  assert.deepEqual([C.belastungsstufe(halten, [satz(1, { dauer_s: 10 }), satz(2, { dauer_s: 10 })], a, true), C.belastungsstufe({ ...halten, saetze: 1 }, [satz(1, { dauer_s: 30 })], a, true)], ['leicht', 'regulaer'])
  assert.deepEqual([11, 15, 16].map(s => C.belastungsstufe({ ...halten, saetze: 1 }, [satz(1, { dauer_s: s })], a, true)), ['leicht', 'leicht', 'regulaer'], 'eine Sekunde mehr ist noch leicht')
  // Deutlich mehr als eine normale Einheit zählt wie damals als hoch, auch wenn es „hoch“ nicht mehr gibt
  const normal = { stufe: 'regulaer', saetze: 2, wiederholungen: 8 }, kraft = { ...a, arbeit: 'kraft' }, n = (k, w) => Array.from({ length: k }, (_, i) => satz(i + 1, { wiederholungen: w }))
  assert.deepEqual([C.belastungsstufe(normal, n(3, 8), kraft, true), C.belastungsstufe(normal, n(4, 8), kraft, true), C.belastungsstufe(normal, n(2, 9), kraft, true), C.belastungsstufe(normal, n(2, 13), kraft, true), C.belastungsstufe(normal, n(4, 8), { ...a, arbeit: 'dehnen' }, true)], ['regulaer', 'hoch', 'regulaer', 'hoch', 'regulaer'])
  // Im Verlauf: gestern leicht unter der alten Dosierung sperrt heute nichts, normal schon
  const x = { ...uebung('UEB-000096'), coach: { ...uebung('UEB-000096').coach, dosierung: WENIG, dosierung_seit: '1.36', haupt: ['zug'], last: { zug: { leicht: 'leicht', regulaer: 'regulaer' } } } }
  const gestern = (soll) => [{ ...ein('g', '2026-12-15T18:00:00+01:00', x, soll, 'erledigt', { eingetragen: Array.from({ length: soll.saetze }, (_, i) => satz(i + 1, { wiederholungen: soll.wiederholungen })) }), katalogstand: '1.34' }]
  const frei = (soll) => plan([x], { einheiten: gestern(soll), pruefen: [x.id] }).pruefung[x.id]
  assert.deepEqual([frei(wdh), frei({ stufe: 'regulaer', saetze: 2, wiederholungen: 10, pause_s: 120 })], [true, false])
})

test('Fehlversuche in einer entfallenen Stufe sperren den Schritt in der normalen nicht', () => {
  const D = { ...WENIG, stufen: { ...WENIG.stufen, regulaer: stufeAus([2, 3], [5, 8], 120) } }, u = geaendert('UEB-000097', D)
  const hoch = { stufe: 'hoch', saetze: 3, wiederholungen: 6, pause_s: 180 }, schritt = { ...hoch, wiederholungen: 7, wdh_saetze: [7, 6, 6] }
  const alt = [['2026-11-16', hoch, 'zu_einfach'], ['2026-11-19', schritt, 'zu_schwer', { von: [6, 6, 6], zu: [7, 6, 6], angenommen: true, art: 'schritt' }], ['2026-11-22', hoch, 'zu_einfach'],
    ['2026-11-25', schritt, 'zu_schwer', { von: [6, 6, 6], zu: [7, 6, 6], angenommen: true, art: 'schritt' }], ['2026-11-28', hoch, 'erledigt']]
    .map(([tag, soll, antwort, angebot = null], i) => ({ ...ein('h' + i, tag + 'T18:00:00+01:00', u, soll, antwort, { angebot }), katalogstand: '1.34' }))
  const neu = ['2026-12-08', '2026-12-11', '2026-12-14'].map((tag, i) => ({ ...ein('n' + i, tag + 'T18:00:00+01:00', u, { stufe: 'regulaer', saetze: 2, wiederholungen: 6, pause_s: 120 }, 'zu_einfach'), katalogstand: '1.36' }))
  assert.ok(plan([u], { einheiten: [...alt, ...neu] }).einheit.uebungen[0].angebot_soll, 'der nächste Schritt wird wieder angeboten')
  // Die Liste „Zurückgestellte Übungen“ sieht es wie der Coach
  const liste = (katalog) => zurueckgestellte({ einheiten: [...alt, ...neu], zustand: C.zustandAusZeilen([]), zone: ZONE, katalog }).map(x => [x.uebung_id, x.gesperrt])
  assert.deepEqual(liste(new Map([[u.id, u]])), []); assert.deepEqual(liste(null), [[u.id, 1]])
})

test('Ohne Katalogstand nachgetragen: Eine andere Messgröße zählt als ältere Dosierung', () => {
  const u = geaendert('UEB-000093', WENIG), zeit = { eingetragen: [1, 2, 3].map(nr => ({ nr, dauer_s: 8, wiederholungen: null })), saetze: 3 }
  const einheiten = (stand) => [8, 12].map(t => ({ ...ein('t' + t, `2026-12-${String(t).padStart(2, '0')}T18:00:00+01:00`, u, {}, 'zu_einfach', zeit), quelle: 'frei', katalogstand: stand }))
  for (const stand of [null, '1.34']) {
    const b = plan([u], { einheiten: einheiten(stand) }).einheit.uebungen[0]
    assert.deepEqual([b.soll.stufe, b.soll.saetze, b.soll.wiederholungen, b.soll.dauer_s], ['regulaer', 2, 3, undefined], String(stand))
    assert.equal(b.angebot_soll, undefined, 'kein Schritt aus umgerechneten Terminen')
  }
  // Ein leerer zweiter Satz macht aus einem Kennenlernsatz keine normale Stufe
  const v = geaendert('UEB-000095', LOESUNGEN), einer = { eingetragen: [{ nr: 1, dauer_s: 8, wiederholungen: null }, { nr: 2, dauer_s: 0, wiederholungen: null }], saetze: 1 }
  assert.equal(plan([v], { einheiten: nach(v, {}, 'erledigt', einer, null) }).einheit.uebungen[0].soll.stufe, 'leicht')
  // Eigene Einheiten und Übungen mit unveränderter Dosierung bleiben in ihrer Messgröße
  const eigene = [{ ...nach(u, { saetze: 3, dauer_s: 40 }, 'erledigt', {}, null)[0], quelle: 'vorlage' }], fest = { ...u, coach: { ...u.coach, dosierung_seit: null } }
  assert.equal(plan([u], { einheiten: eigene }).einheit.uebungen[0].soll.dauer_s, 40)
  assert.equal(plan([fest], { einheiten: nach(fest, { saetze: 3, dauer_s: 40 }, 'erledigt', {}, null) }).einheit.uebungen[0].soll.dauer_s, 40)
})

test('Ältere Dosierung: Versionen als Zahlen verglichen, unbekannt heißt nein; Erholung nach damaliger Stufe', () => {
  const c = geaendert('UEB-000093', WENIG).coach
  assert.deepEqual(['1.9', '1.34', '1.36', '1.40', '2.0', null, undefined, 'x'].map(s => C.dosierungAlt(s, c)), [true, true, false, false, false, false, false, false])
  assert.equal(C.dosierungAlt('1.34', { ...c, dosierung_seit: null }), false)
  // „hoch“ gibt es nicht mehr, gemacht wurde es trotzdem: Hauptarbeit zählt im Verlauf weiter als hoch, im Plan nicht
  const k = { bereiche: ['beine', 'rumpf'], haupt: ['beine'], klasse: 'regulaer', last: { beine: { leicht: 'leicht', regulaer: 'regulaer' }, rumpf: { leicht: 'leicht', regulaer: 'regulaer' } } }
  assert.deepEqual([...C.klassenBei(k, 'hoch', { frueher: true })], [['beine', 'hoch'], ['rumpf', 'regulaer']]); assert.deepEqual([...C.klassenBei(k, 'hoch')], [['beine', 'regulaer'], ['rumpf', 'regulaer']])
  // Eine Vorlage in Wiederholungen für eine Übung in Sekunden ist mit zwei Sätzen keine leichte Belastung
  const z = geaendert('UEB-000094', ZEIT).coach
  // Offene eigene Vorgabe am Board: Griff und Seite bleiben, die Belastung zählt vorsichtig als normal
  const board = { saetze: 1, board_seite: 1, griff: 'bm_leiste_32' }, hang = [{ nr: 1, wiederholungen: 3, dauer_s: null }]
  assert.deepEqual([C.gemachtesSoll(board, hang, z), C.belastungsstufe(board, hang, z)], [board, 'regulaer'])
  assert.deepEqual([C.belastungsstufe({}, [1, 2, 3].map(nr => ({ nr, wiederholungen: 20 })), z), C.belastungsstufe({ stufe: 'leicht', saetze: 4, dauer_s: 40 }, [], uebung('UEB-000095').coach)], ['regulaer', 'hoch'], 'ohne Plan zählen die eingetragenen Sätze, viele Sätze als hoch')
  assert.deepEqual([C.belastungsstufe({ stufe: 'leicht', saetze: 2, wiederholungen: 20 }, [], z), C.belastungsstufe({ stufe: 'leicht', saetze: 1, wiederholungen: 20 }, [], z), C.belastungsstufe({ stufe: 'leicht', saetze: 2, dauer_s: 15 }, [], z)], ['regulaer', 'leicht', 'leicht'])
})

test('Kein Angebot trägt leere Felder: Der Abgleich nimmt sie nicht an', () => {
  const u = uebung('UEB-000097'), l = u.coach.dosierung.stufen.leicht
  const r = plan([u], { einheiten: [ein('e1', '2026-12-10T18:00:00+01:00', u, { stufe: 'leicht', saetze: 1, wiederholungen: l.bereich[0] }, 'erledigt', { eingetragen: [{ nr: 1, wiederholungen: Math.max(1, l.bereich[0] - 2) }] })] }).einheit.uebungen[0]
  assert.ok(r.angebot_soll, 'Angebot zurück an die Untergrenze'); for (const x of [r.soll, r.angebot_soll, r.alternativ?.angebot_soll]) if (x) assert.ok(Object.values(x).every(v => v !== null && v !== undefined), JSON.stringify(x))
})

test('Korrigierte Sätze und freies Training stehen in der nächsten Vorgabe', () => {
  const u = uebung('UEB-000092')
  const naechste = (soll, eingetragen, mehr = {}) => plan([u], { einheiten: [ein('e1', '2026-12-10T18:00:00+01:00', u, soll, 'erledigt', { eingetragen, saetze: eingetragen.length, ...mehr })] }).einheit.uebungen[0]
  const R = { stufe: 'regulaer', saetze: 2, wiederholungen: 8, pause_s: 120 }
  const o = u.coach.dosierung.stufen.regulaer.bereich[0]
  const a = naechste({ ...R, wiederholungen: o + 2 }, [{ nr: 1, wiederholungen: o + 1 }, { nr: 2, wiederholungen: o }], { kg: 12.5 })
  assert.deepEqual([a.art, a.vorgabe, a.zuletzt_kg, a.soll.last_kg], ['vertraut', [o + 1, o], 12.5, 12.5])
  const frei = naechste({}, [{ nr: 1, wiederholungen: o + 1 }, { nr: 2, wiederholungen: o + 1 }], { kg: 10 })
  assert.deepEqual([frei.art, frei.vorgabe, frei.stufe], ['vertraut', [o + 1, o + 1], 'regulaer'], 'freies Training zählt als Beleg')
})

test('Nach „Zu schwer“ beginnt die Zählung für einen Schritt neu', () => {
  const s = { stufe: 'regulaer', saetze: 2, wiederholungen: 8 }, x = (tag, antwort, soll = s, angebot = null) => ({ tag, soll, antwort, angebot, start: tag + 'T18:00:00+01:00' })
  const vorher = [x('2026-11-01', 'zu_einfach'), x('2026-11-04', 'zu_einfach'), x('2026-11-07', 'zu_schwer', { ...s, wiederholungen: 9, wdh_saetze: [9, 8] }, { von: [8, 8], zu: [9, 8], art: 'schritt', angenommen: true })]
  assert.equal(C.stand([...vorher, x('2026-11-10', 'zu_einfach')], { maximum_pro_satz: 12 }).signal, false)
  assert.equal(C.stand([...vorher, x('2026-11-10', 'zu_einfach'), x('2026-11-13', 'zu_einfach')], { maximum_pro_satz: 12 }).signal, true)
})

test('Sechs Wochen mit dem echten Katalog: Grundbewegungen kommen wieder, die Zeit ist genutzt, nichts wiederholt sich blind', { skip: ohneKatalog }, () => {
  const roh = JSON.parse(readFileSync(KATALOG_DATEI, 'utf8'))
  const uebungen = roh.filter(d => d.ordnung?.liste === 'Auswahl').map(d => {
    const { alternativen, bankZusatz } = anforderungen(d)
    return { id: d.id, name: d.name, grund_id: d.ordnung.grund_id, grunduebung: d.ordnung.grunduebung, liste: d.ordnung.liste, level: d.level, keller: d.umgebung?.keller, garten: d.umgebung?.garten, ort_moeglich: d.umgebung?.ort_moeglich ?? null,
      alternativen, bank_zusatz: bankZusatz, geraet: d.umgebung?.geraet, muskeln_primaer: d.muskeln?.primaer || [], muskeln_sekundaer: d.muskeln?.sekundaer || [], coach: C.coachMerkmale(d), waehlbar: true }
  })
  const funktionen = new Map(STANDARDGERAETE.filter(g => g.lage.includes('drinnen')).flatMap(g => g.funktionen).map(f => [f, { bestand: true, gesperrt: false, gewaehlt: true }]))
  const verfuegbar = uebungen.filter(u => bewerten(u, { katalog_ort: 'keller', art: 'drinnen' }, funktionen).status === 'verfuegbar').map(u => u.id)
  const von = new Map(uebungen.map(u => [u.id, u]))
  const einheiten = [], muster = {}, namen = {}
  let minuten = 0, regulaer = 0, plaetze = 0
  for (let w = 0; w < 6; w++) for (const t of [0, 2, 4]) {
    const beginn = C.datumPlus('2026-11-02', w * 7 + t) + 'T18:00:00+01:00'
    const e = { jetzt: beginn, zone: ZONE, aktion: 'vorschlag', minuten: 30, profil: { bouldern: false, erfahrung: 'etwas' }, ziele: [ziel('kraft')], sporttage: [], einheiten: structuredClone(einheiten), tests: [], katalog: { version: '1.33', uebungen }, verfuegbar }
    const r = C.entscheide(e)
    assert.equal(r.art, 'VORSCHLAG', beginn + ' ' + JSON.stringify([r.grund, r.ausgeschlossen]).slice(0, 600))
    assert.deepEqual(C.entscheide(e), r, 'gleiche Eingaben, gleiche Einheit')
    assert.ok(r.einheit.minuten <= 30); minuten += r.einheit.minuten
    if (!einheiten.length) assert.deepEqual(r.einheit.uebungen.map(b => b.muster).sort(), ['druck', 'huefte', 'knie', 'rumpf', 'zug'], 'die erste Einheit lernt alle Grundbewegungen kennen')
    assert.equal(new Set(ids(r)).size, r.einheit.uebungen.length, 'keine Übung doppelt')
    einheiten.push({ id: 'e' + einheiten.length, quelle: 'coach', begonnen_am: beginn, beendet_am: new Date(Date.parse(beginn) + r.einheit.minuten * 60000).toISOString(),
      uebungen: r.einheit.uebungen.map((b, i) => {
        const soll = b.angebot_vorgewaehlt ? b.angebot_soll : b.soll
        plaetze++; if (soll.stufe !== 'leicht') regulaer++
        muster[b.muster] = (muster[b.muster] || 0) + 1; namen[b.uebung_id] = (namen[b.uebung_id] || 0) + 1
        return { id: `e${einheiten.length}-${i}`, uebung_id: b.uebung_id, soll, saetze: soll.saetze, antwort: 'erledigt', letzter_satz: null, angebot: b.angebot ? { von: b.vorgabe, zu: b.angebot, art: b.angebot_art, angenommen: !!b.angebot_vorgewaehlt } : null }
      }) })
  }
  for (const m of ['knie', 'druck', 'zug', 'huefte', 'rumpf']) assert.ok(muster[m] >= 9, `${m}: ${muster[m]} Mal in sechs Wochen`)
  assert.ok(regulaer / plaetze > 0.6, `normale Stufe in ${Math.round(100 * regulaer / plaetze)} % der Übungen`)
  assert.ok(minuten / 18 >= 26, `im Mittel ${(minuten / 18).toFixed(1)} von 30 Minuten`)
  assert.ok(Object.values(namen).filter(n => n >= 3).length >= 8, 'mindestens acht Übungen dreimal oder öfter')
  assert.ok(Object.keys(namen).length >= 12, `und trotzdem mindestens zwölf verschiedene, hier ${Object.keys(namen).length}`)
  assert.ok(Object.keys(namen).every(id => Math.abs(von.get(id).level - 2) <= 1), 'nur Übungen, die zum Können passen')
})

test('Gewicht eines Termins: das leichteste der eingetragenen Sätze, ohne Sätze das bestätigte aus dem Plan', () => {
  const zeile = (saetze, soll, wert) => C.verlaufAusZeilen({
    einheit: [{ id: 'e', daten: { quelle: 'coach', begonnen_am: '2026-12-10T18:00:00Z', beendet_am: '2026-12-10T18:30:00Z' } }],
    einheit_uebung: [{ id: 'u', daten: { einheit_id: 'e', uebung_id: 'UEB-000001', name: 'X', reihenfolge: 0, soll } }],
    satz: saetze.map((s, i) => ({ id: 's' + i, daten: { einheit_uebung_id: 'u', nr: i + 1, ...s } })), rueckmeldung: wert ? [{ id: 'u', daten: { wert } }] : []
  })[0].uebungen[0].kg
  assert.equal(zeile([{ wiederholungen: 12, last_kg: 10 }, { wiederholungen: 8, last_kg: 12.5 }], REG(), 'erledigt'), 10)
  assert.equal(zeile([], { ...REG(), last_kg: 10 }, 'erledigt'), 10)
  assert.equal(zeile([], { ...REG(), last_kg: 10 }, 'zu_schwer'), null)
  assert.equal(zeile([{ wiederholungen: 8, last_kg: null }], { ...REG(), last_kg: 10 }, 'erledigt'), null)
})

test('Einheit erst Tage später beendet: Die Erholung zählt ab dem letzten Eintrag', () => {
  const a = uebung('UEB-000001')
  const e = { id: 'e', quelle: 'coach', begonnen_am: '2026-12-10T18:00:00+01:00', beendet_am: '2026-12-14T09:00:00+01:00', uebungen: [{ id: 'u', uebung_id: a.id, soll: REG(), reihenfolge: 0, saetze: 1,
    eingetragen: [{ nr: 1, wiederholungen: 8 }], letzter_satz: '2026-12-10T18:20:00+01:00', rueckmeldung_am: null, antwort: 'erledigt' }] }
  const katalog = new Map([[a.id, a]])
  const ende = (x) => new Date(C.belastungsereignisse({ einheiten: [x], katalog, jetzt: '2026-12-14T10:00:00+01:00', zone: 'Europe/Berlin' })[0].ende).toISOString()
  assert.equal(ende(e), '2026-12-10T17:20:00.000Z')
  // Über Mitternacht trainiert und gleich beendet: das echte Ende
  assert.equal(ende({ ...e, beendet_am: '2026-12-11T00:40:00+01:00', uebungen: [{ ...e.uebungen[0], letzter_satz: '2026-12-11T00:30:00+01:00' }] }), '2026-12-10T23:40:00.000Z')
})

test('Offene Beschwerden halten Vorschlag, Prüfung und Tests an, bis die Person sie aufhebt', () => {
  const u = uebung('UEB-000900'), zeile = (daten) => C.zustandAusZeilen([{ daten: { schluessel: 'beschwerden', daten } }])
  const offen = zeile({ ab: '2026-12-14T18:00:00+01:00' })
  for (const mehr of [{}, { aktion: 'test', minuten: 14 }, { pruefen: [u.id] }]) {
    const r = plan([u], { zustand: offen, ...mehr })
    assert.equal(r.art, 'STOPP'); assert.deepEqual(r.grund, { schluessel: 'coach.grund.beschwerden_offen', werte: { seit: '2026-12-14' } })
    assert.deepEqual(r.hinweise.map(h => h.schluessel), ['coach.hinweis.notruf'])
  }
  assert.equal(plan([u], { zustand: offen, aktion: 'verlauf' }).art, 'NUR_ANSICHT', 'ansehen geht immer')
  assert.equal(plan([u], { zustand: zeile({ ab: '2026-12-14T18:00:00+01:00', aus: true }) }).art, 'VORSCHLAG', 'aufgehoben')
})

test('Reicht nur die Zeit nicht: der Coach nennt die kürzeste Zeit, mit der etwas passt', () => {
  const u = uebung('UEB-000901')
  const r = plan([u], { minuten: 5 })
  assert.equal(r.art, 'KEIN_BAUSTEIN'); assert.equal(r.grund.werte.haeufigster, 'zeit')
  const n = r.grund.werte.minuten_noetig
  assert.ok(n > 5 && n <= 15, String(n))
  assert.equal(plan([u], { minuten: n }).art, 'VORSCHLAG'); assert.equal(plan([u], { minuten: n - 1 }).art, 'KEIN_BAUSTEIN')
})

test('Der Vorschlag nennt Körperbereiche, die noch auf ihre volle Frist warten', () => {
  const zug = uebung('UEB-000902', { pr: { klasse: 'kraft', haupt: ['zug'] } }), beine = uebung('UEB-000903', { primaer: ['quadrizeps'] })
  const r = plan([zug, beine], { einheiten: [ein('e1', '2026-12-15T18:00:00+01:00', zug, REG())] })
  const w = r.bereiche_ab.find(x => x.bereich === 'zug')
  assert.equal(w.art, 'training'); assert.equal(w.tag, '2026-12-15')
  assert.ok(new Date(w.ab) > new Date('2026-12-16T18:00:00+01:00') && new Date(w.ab) < new Date('2026-12-17T19:00:00+01:00'), w.ab)
  assert.equal(plan([zug, beine]).bereiche_ab, undefined, 'ohne Training keiner')
})

test('Die Prüfung vor dem Start liefert die Vorgabe des Coachs mit', () => {
  const u = uebung('UEB-000904'), neu = uebung('UEB-000905')
  const einheiten = tage(3, '2026-12-13').map((t, i) => ein('v' + i, t, u, REG(9), 'erledigt', { eingetragen: null, kg: 22.5 }))
  const r = plan([u, neu], { einheiten, pruefen: [u.id, neu.id, 'UEB-999999'] })
  assert.equal(r.art, 'PRUEFUNG')
  assert.equal(r.vorgaben[u.id].soll.wiederholungen, 9); assert.equal(r.vorgaben[u.id].zuletzt_kg, 22.5)
  assert.equal(r.vorgaben[neu.id].soll.stufe, 'leicht'); assert.equal(r.vorgaben[neu.id].art, 'kennenlernen')
  assert.equal(r.vorgaben['UEB-999999'], undefined)
})

test('„Andere Einheit“: heute schon Gezeigtes kommt nicht wieder; gibt es nichts anderes, bleibt der Vorschlag mit einem Hinweis', () => {
  const latzug = uebung('UEB-000910', { grund_id: 'GRU-001' }), rudern = uebung('UEB-000911', { grund_id: 'GRU-001', name: 'Latzug eng' }), beine = uebung('UEB-000912', { grund_id: 'GRU-029', primaer: ['quadrizeps'] })
  const k = [latzug, rudern, beine], erst = plan(k)
  assert.equal(erst.art, 'VORSCHLAG')
  const neu = plan(k, { andere: ids(erst).filter(x => x !== beine.id) })
  assert.equal(neu.art, 'VORSCHLAG')
  assert.deepEqual(ids(neu).filter(x => ids(erst).includes(x) && x !== beine.id), [], 'nichts davon doppelt')
  // Alles schon gezeigt: derselbe Vorschlag wie zuerst, mit dem Hinweis
  const leer = plan(k, { andere: k.map(u => u.id) })
  assert.deepEqual(ids(leer), ids(erst)); assert.ok(leer.hinweise.some(h => h.schluessel === 'coach.hinweis.keine_andere'))
  assert.ok(!erst.hinweise.some(h => h.schluessel === 'coach.hinweis.keine_andere'))
  // Die Prüfung einer eigenen Einheit und Tage ohne Vorschlag bleiben, wie sie sind
  assert.deepEqual(plan(k, { andere: [latzug.id], pruefen: [latzug.id] }).eignung, plan(k, { pruefen: [latzug.id] }).eignung)
  assert.equal(plan(k, { andere: [latzug.id], heute: { frei: true } }).art, 'FREI')
})
