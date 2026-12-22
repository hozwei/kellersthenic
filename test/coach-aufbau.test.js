// Fachkonzept 1.8: Bewegungsmuster, Stammübungen, Zielniveau, Vorgaben und Schritte, Zeitnutzung, ruhige Einheit (ohne Datenbank).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import * as C from '../gemeinsam/coach/index.js'
import { anforderungen, bewerten, STANDARDGERAETE } from '../gemeinsam/coach/geraete.js'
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
