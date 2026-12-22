// Coach 1.8 über mehrere Termine: „Andere Einheit“, Neubewertung, „Kenne ich schon“, Halten und Griffbrett, korrigierte Sätze, Schritte mit
// drittem Satz, Weg zur Zielübung nach „Zu schwer“, spät gemeldete Sporttage, Tests am Griffbrett (ohne Datenbank).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import * as C from '../gemeinsam/coach/index.js'
import * as E from '../gemeinsam/einheiten.js'
import { suchrang } from '../gemeinsam/suche.js'
import { geprueft } from './hilfe.js'

const ZONE = 'Europe/Berlin', JETZT = '2026-12-16T18:00:00+01:00' // Mittwoch
const KATALOG_DATEI = new URL('../katalog/Katalog.json', import.meta.url), ohneKatalog = !existsSync(KATALOG_DATEI) && 'katalog/ fehlt'

let nr = 200
function uebung(id, o = {}) {
  const d = { id, art: o.art || 'Kraft', belastungsart: 'Dynamisch mit kontrollierter Umkehr', seite: 'Beidseitig gleichzeitig',
    muskeln: { primaer: o.primaer || ['latissimus'], sekundaer: [], stabilisierend: [] }, umgebung: { geraet: o.geraet || 'none' },
    training: {}, verbindungen: (o.vor || []).map(ziel => ({ lernschritt: { ausgang: id, ziel } })), sicherheit: { pruefung: 'NICHT_BEWERTET' }, bouldern: { nutzen: 'x' } }
  return { id, name: o.name || id, grund_id: o.grund_id || 'GRU-' + (++nr), grunduebung: null, level: o.level ?? 2, muskeln_primaer: d.muskeln.primaer, muskeln_sekundaer: [],
    animation: null, waehlbar: true, coach: C.coachMerkmale(geprueft(d, o.pr || {})) }
}
const ziel = (art, rang = 1, mehr = {}) => ({ id: 'z' + rang, art, rang, aktiv: true, ...mehr })
const LEICHT = { stufe: 'leicht', saetze: 1, wiederholungen: 5, pause_s: 90 }
const REG = (w = 8, saetze = 2, mehr = {}) => ({ stufe: 'regulaer', saetze, wiederholungen: w, pause_s: 120, ...mehr })
/** Eine Einheit mit einer Übung; ist: eingetragene Werte je Satz. */
function ein(beginn, u, soll, antwort = 'erledigt', { ist = null, kg = null, ...mehr } = {}) {
  const id = u.id + beginn
  return { id, quelle: 'coach', begonnen_am: beginn, beendet_am: new Date(Date.parse(beginn) + 30 * 60000).toISOString(),
    uebungen: [{ id: id + '-0', uebung_id: u.id, soll, saetze: ist ? ist.length : soll.saetze, eingetragen: ist?.map((w, i) => ({ nr: i + 1, wiederholungen: soll.dauer_s ? null : w, dauer_s: soll.dauer_s ? w : null })), kg, antwort, angebot: null, letzter_satz: null, ...mehr }] }
}
const plan = (katalog, mehr = {}) => C.entscheide({ jetzt: JETZT, zone: ZONE, aktion: 'vorschlag', minuten: 30, profil: { bouldern: false, erfahrung: 'etwas' }, ziele: [ziel('kraft')],
  sporttage: [], einheiten: [], tests: [], katalog: { version: '1.33', uebungen: katalog }, verfuegbar: katalog.map(u => u.id), ...mehr })
const ids = (r) => (r.einheit?.uebungen || []).map(b => b.uebung_id)
const block = (r, u) => r.einheit?.uebungen.find(b => b.uebung_id === u.id)
/** n Trainingstage im Abstand von drei Tagen, der letzte am Sonntag vor JETZT. */
const tage = (n, ab = '2026-12-13') => Array.from({ length: n }, (_, i) => C.datumPlus(ab, -3 * (n - 1 - i)) + 'T18:00:00+01:00')
const zustand = (...zeilen) => C.zustandAusZeilen(zeilen.map(([schluessel, daten]) => ({ daten: { schluessel, daten } })))
const hinweis = (r, k) => r.hinweise.some(h => h.schluessel === 'coach.hinweis.' + k)
const HALTEN = { messgroesse: 'haltezeit_s', je_seite: false, stufen: { leicht: { saetze: [2, 3], bereich: [5, 8], pause_s: 90 }, regulaer: { saetze: [3, 4], bereich: [6, 10], pause_s: 120 }, hoch: null } }

test('„Andere Einheit“ mit Verlauf: laufende Stammübungen treten zurück; ohne andere Übung derselbe Vorschlag mit Hinweis', () => {
  const zug = uebung('UEB-000201', { grund_id: 'GRU-027' }), latzug = uebung('UEB-000202', { grund_id: 'GRU-024' }), beine = uebung('UEB-000203', { grund_id: 'GRU-001', primaer: ['quadrizeps'] }), split = uebung('UEB-000204', { grund_id: 'GRU-002', primaer: ['quadrizeps'] })
  const einheiten = tage(4).flatMap((t, i) => [ein(t, zug, i ? REG() : LEICHT), ein(t.replace('18:', '19:'), beine, i ? REG() : LEICHT)])
  const erst = plan([zug, latzug, beine, split], { einheiten })
  assert.ok(ids(erst).includes(zug.id) && ids(erst).includes(beine.id))
  const neu = plan([zug, latzug, beine, split], { einheiten, andere: ids(erst) })
  assert.deepEqual(ids(neu).filter(x => ids(erst).includes(x)), []); assert.ok(!hinweis(neu, 'keine_andere')); assert.ok(ids(neu).length)
  const keine = plan([zug, beine], { einheiten, andere: [zug.id, beine.id] })
  assert.deepEqual(ids(keine).sort(), [zug.id, beine.id]); assert.ok(hinweis(keine, 'keine_andere'))
})

test('„Andere Einheit“ gilt auch für die ruhige und für die kürzere Einheit vor einem Termin', () => {
  const a = uebung('UEB-000211', { grund_id: 'GRU-001', primaer: ['quadrizeps'] }), dehnen = (id) => uebung(id, { grund_id: 'GRU-086', art: 'Beweglichkeit', primaer: ['beinbeuger'], pr: { klasse: 'leicht' } })
  const m = dehnen('UEB-000212'), n = dehnen('UEB-000213'), gestern = [ein('2026-12-15T18:00:00+01:00', a, REG())]
  const ruhig = plan([a, m, n], { einheiten: gestern })
  assert.equal(ruhig.erholung, true)
  const andere = plan([a, m, n], { einheiten: gestern, andere: ids(ruhig) })
  assert.equal(andere.erholung, true); assert.deepEqual(ids(andere).filter(x => ids(ruhig).includes(x)), []); assert.equal(ids(andere).length, 1)
  assert.ok(hinweis(plan([a, m, n], { einheiten: gestern, andere: [m.id, n.id] }), 'keine_andere'))
  // Vor dem Bouldertermin reicht es nur für eine kürzere Einheit; auch dort kommt die andere Übung
  const zug = uebung('UEB-000214', { grund_id: 'GRU-027' }), latzug = uebung('UEB-000215', { grund_id: 'GRU-024' }), termin = [{ id: 's', art: 'bouldern', datum: '2026-12-18', beginn: '2026-12-18T14:40:00+01:00', status: 'geplant' }]
  const vor = { minuten: 60, profil: { bouldern: true, erfahrung: 'etwas' }, sporttage: termin, einheiten: [ein('2026-12-09T18:00:00+01:00', zug, REG()), ein('2026-12-10T18:00:00+01:00', latzug, REG())] }
  const kurz = plan([zug, latzug], vor)
  assert.ok(hinweis(kurz, 'kuerzer'))
  assert.deepEqual(ids(plan([zug, latzug], { ...vor, andere: ids(kurz) })), [zug.id, latzug.id].filter(x => !ids(kurz).includes(x)))
})

test('Ruhige Einheit für ein gewähltes Nebenziel bleibt dessen Vorschlag (sonst ließe sie sich nicht starten)', () => {
  const a = uebung('UEB-000221', { grund_id: 'GRU-001', primaer: ['quadrizeps'] }), m = uebung('UEB-000222', { grund_id: 'GRU-086', art: 'Beweglichkeit', primaer: ['beinbeuger'], pr: { klasse: 'leicht' } })
  const mehr = { ziele: [ziel('gleichgewicht'), ziel('kraft', 2)], einheiten: [ein('2026-12-15T18:00:00+01:00', a, REG())] }
  const r = plan([a, m], { ...mehr, ziel_id: 'z2' })
  assert.equal(r.erholung, true); assert.deepEqual([r.ziel.id, r.ziel.gewaehlt], ['z2', true])
  assert.equal(plan([a, m], { ...mehr, ziele: [ziel('kraft')] }).ziel.gewaehlt, false, 'das Hauptziel ist keine eigene Wahl')
})

test('Neubewertung einer zurückgestellten Übung bei zwei Zielen: Der Coach plant sie als neu, statt abzustürzen', () => {
  const u = uebung('UEB-000231', { grund_id: 'GRU-044', primaer: ['bauch'] }), b = uebung('UEB-000232', { grund_id: 'GRU-001', primaer: ['quadrizeps'] }), [t1, t2] = tage(2)
  const einheiten = [ein(t1, u, LEICHT, 'zu_schwer'), ein(t2, u, LEICHT, 'zu_schwer')], mehr = { ziele: [ziel('kraft'), ziel('bouldern', 2)], einheiten }
  assert.ok(!ids(plan([u, b], mehr)).includes(u.id))
  for (const minuten of [15, 30, 60]) assert.equal(block(plan([u, b], { ...mehr, minuten, zustand: zustand(['neubewertung:' + u.id, { ab: '2026-12-15T08:00:00+01:00' }]) }), u)?.art, 'kennenlernen')
})

test('„Kenne ich schon“ gilt nur bis zum nächsten Neuanfang: nach Wiedereinstieg und Neubewertung wieder leicht, neu markiert gilt es weiter', () => {
  const u = uebung('UEB-000241', { primaer: ['quadrizeps'] }), k = ['bekannt:' + u.id, { ab: '2026-10-01T10:00:00+02:00' }], art = (...z) => block(plan([u], { zustand: zustand(...z) }), u).art
  assert.equal(art(k), 'bekannt')
  assert.equal(art(k, ['abschnitt', { ab: '2026-12-15T10:00:00+01:00' }]), 'kennenlernen')
  assert.equal(art(k, ['neubewertung:' + u.id, { ab: '2026-12-15T10:00:00+01:00' }]), 'kennenlernen')
  assert.equal(art(['bekannt:' + u.id, { ab: '2026-12-16T10:00:00+01:00' }], ['abschnitt', { ab: '2026-12-15T10:00:00+01:00' }]), 'bekannt')
})

test('Übungen mit mindestens drei Sätzen in der normalen Stufe behalten sie und steigern sich', () => {
  const u = uebung('UEB-000251', { art: 'Haltekraft', primaer: ['trizeps'], pr: { klasse: 'halten', dosierung: HALTEN } }), S = (s, n = 3) => ({ stufe: 'regulaer', saetze: n, dauer_s: s, pause_s: 120 })
  const nach = (soll, n, antwort = 'erledigt', mehr = {}) => block(plan([u], { einheiten: tage(n).map(t => ein(t, u, soll, antwort)), ...mehr }), u)
  assert.deepEqual([nach(S(6), 1).stufe, nach(S(6), 1).vorgabe], ['regulaer', [6, 6, 6]])
  assert.deepEqual(nach(S(6), 2, 'zu_einfach').angebot, [7, 7, 7])
  // Der zusätzliche vierte Satz hängt an der Zeit: ohne ihn bleibt es dieselbe Vorgabe
  assert.deepEqual(nach(S(6, 4), 2, 'erledigt', { minuten: 12 }).vorgabe, [6, 6, 6])
  // Griffbrett: vier geprüfte Sätze bleiben vier, ohne vorgewählten Schritt
  const g = uebung('UEB-000252', { primaer: ['fingerbeuger_tief'], pr: { klasse: 'halten', auflagen: ['A-FINGER'], dosierung: { ...HALTEN, stufen: { leicht: { saetze: [3, 4], bereich: [7, 10], pause_s: 180 }, regulaer: { saetze: [4, 5], bereich: [7, 10], pause_s: 180 }, hoch: null } } } })
  const b = block(plan([g], { minuten: 45, profil: { bouldern: true, erfahrung: 'erfahren', geburtsjahr: 1990, auflagen: ['A-FINGER'] }, ziele: [ziel('bouldern')], einheiten: tage(3).map(t => ein(t, g, { stufe: 'regulaer', saetze: 4, dauer_s: 7, pause_s: 180 })) }), g)
  assert.deepEqual([b.stufe, b.vorgabe, b.angebot], ['regulaer', [7, 7, 7, 7], undefined])
})

test('Korrigierte Sätze unter dem Bereich: Das Gemachte ist die nächste Vorgabe, die Untergrenze steht zur Wahl und ist nicht vorgewählt', () => {
  const u = uebung('UEB-000261', { geraet: 'kurzhanteln' })
  const nach = (soll, ist, mehr = {}) => block(plan([u], { minuten: 20, einheiten: [ein('2026-12-10T18:00:00+01:00', u, REG()), ein('2026-12-13T18:00:00+01:00', u, soll, 'erledigt', { ist, ...mehr })] }), u)
  const b = nach(REG(), [6, 6])
  assert.deepEqual([b.vorgabe, b.angebot, b.angebot_vorgewaehlt], [[6, 6], [8, 8], undefined])
  assert.equal(b.stufe, 'regulaer', 'für Pause und Abstand zählt die geplante Stufe'); assert.equal(b.soll.pause_s, 120)
  assert.deepEqual([nach(REG(10), [10, 7]).vorgabe, nach(REG(10), [10, 7]).angebot], [[10, 7], [10, 8]])
  // Beim nächsten Mal wieder so gemacht: Es bleibt dabei, auch ohne eingetragene Sätze
  assert.deepEqual(nach(REG(6), [6, 6]).vorgabe, [6, 6]); assert.deepEqual([nach(REG(6), null).vorgabe, nach(REG(6), null).angebot], [[6, 6], [8, 8]])
  assert.deepEqual([nach(REG(), [8, 8]).vorgabe, nach(REG(), [8, 8]).angebot], [[8, 8], undefined])
  // Ein schwächerer dritter Satz ändert nichts an den zwei Sätzen in der normalen Stufe
  assert.deepEqual([nach(REG(8, 3), [8, 8, 6]).stufe, nach(REG(8, 3), [8, 8, 6]).vorgabe], ['regulaer', [8, 8]])
  // In der hohen Stufe nie dasselbe schwere Gewicht mit mehr Wiederholungen
  const hoch = nach({ stufe: 'hoch', saetze: 3, wiederholungen: 6, pause_s: 180, last_kg: 30 }, [6, 6, 5], { kg: 30 })
  assert.deepEqual([hoch.stufe, hoch.vorgabe, hoch.angebot, hoch.angebot_soll.last_kg], ['hoch', [6, 6, 5], [6, 6, 6], 30])
  // Die leichte Stufe nach „Zu schwer“ ist ein Satz, nicht die korrigierte Vorgabe
  const schwer = block(plan([u], { einheiten: [ein('2026-12-07T18:00:00+01:00', u, REG(), 'erledigt', { ist: [6, 6] }), ein('2026-12-13T18:00:00+01:00', u, REG(), 'zu_schwer')] }), u)
  assert.deepEqual([schwer.stufe, schwer.vorgabe], ['leicht', [5]])
})

test('Mehrere Sätze haben immer eine Pause: leichtere Vorgabe nach „Zu schwer“ und Übung einer eigenen Einheit', () => {
  const u = uebung('UEB-000271', { art: 'Haltekraft', primaer: ['bauch'], pr: { klasse: 'halten' } }), S = (s) => ({ stufe: 'regulaer', saetze: 2, dauer_s: s, pause_s: 90 }), [t1, t2, t3] = tage(3)
  const b = block(plan([u], { einheiten: [ein(t1, u, S(15), 'erledigt', { ist: [13, 13] }), ein(t2, u, S(15), 'erledigt', { ist: [13, 13] }), ein(t3, u, S(15), 'zu_schwer')] }), u)
  assert.deepEqual([b.art, b.vorgabe, b.soll.pause_s], ['leichter', [13, 13], 60])
  assert.deepEqual(E.vorlageSoll(uebung('UEB-000272')), { stufe: 'leicht', saetze: 2, wiederholungen: 5, pause_s: 90 })
})

test('Schritt in die hohe Stufe: ihre geprüfte Satzzahl und mehr Gewicht als bisher', () => {
  const u = uebung('UEB-000281', { geraet: 'kurzhanteln' }), mal = (antwort) => (t, i, l) => ein(t, u, REG(12, 3), i >= l.length - 2 ? antwort : 'erledigt', { kg: 20 })
  const b = block(plan([u], { minuten: 60, profil: { bouldern: false, erfahrung: 'erfahren' }, einheiten: tage(5).map(mal('zu_einfach')) }), u)
  assert.equal(b.angebot_soll.stufe, 'hoch'); assert.deepEqual(b.angebot, [6, 6, 6]); assert.deepEqual([b.angebot_soll.last_kg, b.angebot_soll.last_ab], [undefined, 20])
  assert.deepEqual([b.vorgabe, b.alternativ.angebot], [[12, 12, 12], [8, 8, 8]], 'in der normalen Stufe bleibt der dritte Satz')
  // Mehr Sätze oder Wiederholungen als geprüft (eigene Vorlage) übernimmt der Coach nur bis zur Obergrenze der Stufe, auch ohne eingetragene Sätze
  const nach = (soll, ist) => block(plan([u], { minuten: 60, profil: { bouldern: false, erfahrung: 'erfahren' }, einheiten: tage(2).map(t => ein(t, u, soll, 'erledigt', { ist })) }), u).vorgabe
  const vier = { stufe: 'hoch', saetze: 4, wiederholungen: 6, pause_s: 180 }
  assert.deepEqual([nach(vier, [6, 6, 6, 6]), nach(vier, null), nach(REG(15, 3), [15, 15, 15])], [[6, 6, 6], [6, 6, 6], [12, 12, 12]])
})

test('Derselbe Schritt ist nach zwei gescheiterten Versuchen gesperrt, auch wenn der dritte Satz dabei war', () => {
  const u = uebung('UEB-000291', { primaer: ['quadrizeps'] }), einheiten = [], versuche = []
  for (let i = 0; i < 40; i++) {
    const t = C.datumPlus('2026-01-05', 3 * i) + 'T18:00:00+01:00', b = plan([u], { jetzt: t, profil: { bouldern: false, erfahrung: 'regelmaessig' }, einheiten }).einheit.uebungen[0]
    const soll = b.angebot ? b.angebot_soll : b.soll, liste = C.vorgabeListe(soll), zuViel = liste.some(w => w > 8)
    if (zuViel) versuche.push(b.angebot.join('+'))
    einheiten.push(ein(t, u, soll, zuViel ? 'zu_schwer' : liste.length < 3 ? 'erledigt' : 'zu_einfach', { angebot: b.angebot ? { von: b.vorgabe, zu: b.angebot, art: b.angebot_art, angenommen: true } : null }))
  }
  assert.deepEqual(versuche, ['9+8+8', '9+8+8'])
})

test('Ist der kleine Schritt nach zwei Fehlversuchen gesperrt, kommt kein größerer als Ersatz: weder mehr Gewicht noch die hohe Stufe', () => {
  const u = uebung('UEB-000292', { geraet: 'kurzhanteln' }), einfach = (t) => ein(t, u, REG(), 'zu_einfach', { kg: 20 }), leicht = (t) => ein(t, u, LEICHT, 'erledigt', { kg: 20 })
  const versuch = (t) => ein(t, u, { ...REG(9), wdh_saetze: [9, 8] }, 'zu_schwer', { kg: 20, angebot: { von: [8, 8], zu: [9, 8], art: 'schritt', angenommen: true } })
  const folge = [einfach, einfach, versuch, leicht, leicht, einfach, einfach, versuch, leicht, leicht, einfach, einfach]
  const nach = (n, erfahrung) => { const T = tage(n), b = block(plan([u], { minuten: 20, profil: { bouldern: false, erfahrung }, einheiten: folge.slice(0, n).map((f, i) => f(T[i])) }), u); return [b.vorgabe, b.angebot_art, b.alternativ?.angebot_art] }
  assert.deepEqual(nach(7, 'etwas'), [[8, 8], 'schritt', 'last'], 'nach einem Fehlversuch noch einmal')
  assert.deepEqual([nach(12, 'etwas'), nach(12, 'erfahren')], [[[8, 8], undefined, undefined], [[8, 8], undefined, undefined]])
})

// ---- Weg zur Zielübung ----
const zugweg = () => {
  const mit = (id, level, mehr = {}) => uebung(id, { grund_id: 'GRU-024', level, ...mehr })
  const klimm = mit('UEB-000304', 4), negativ = mit('UEB-000303', 3), band = mit('UEB-000302', 2), rudern = uebung('UEB-000301', { grund_id: 'GRU-027', level: 1 })
  return { klimm, negativ, band, rudern, alle: [klimm, negativ, band, rudern, uebung('UEB-000305', { grund_id: 'GRU-001', primaer: ['quadrizeps'] })] }
}
const weg = (alle, einheiten, mehr = {}) => plan(alle, { ziele: [ziel('kraft', 1, { uebung_id: 'UEB-000304' })], einheiten, ...mehr }).einheit?.uebungen.find(b => b.zielweg)?.uebung_id

test('Weg zur Zielübung: War der leichteste Schritt zu schwer, hilft dieselbe Bewegung in einer anderen Richtung, dann folgt ein neuer Versuch', () => {
  const k = zugweg(), [t1, t2, t3, t4] = tage(4)
  assert.equal(weg(k.alle, []), k.band.id)
  const schwer = [ein(t1, k.band, LEICHT, 'zu_schwer')]
  assert.equal(weg(k.alle, schwer), k.rudern.id, 'nicht dieselbe Vorgabe noch einmal')
  assert.equal(weg(k.alle, [...schwer, ein(t2, k.rudern, REG())]), k.rudern.id, 'ein Tag reicht nicht')
  assert.equal(weg(k.alle, [...schwer, ein(t2, k.rudern, REG()), ein(t3, k.rudern, REG(), 'zu_einfach')]), k.band.id)
  // Ohne leichtere Übung in der ganzen Bewegung bleibt nur der neue Versuch
  assert.equal(weg(k.alle.filter(u => u !== k.rudern), [ein(t4, k.band, LEICHT, 'zu_schwer')]), k.band.id)
})

test('Weg zur Zielübung: Über einen zurückgestellten Schritt geht es nicht einfach zum schwereren weiter', () => {
  const k = zugweg(), [t1, t2, t3, t4, t5, t6, t7, t8] = tage(8)
  const zweimal = [ein(t1, k.band, LEICHT, 'zu_schwer'), ein(t2, k.rudern, REG()), ein(t3, k.rudern, REG()), ein(t4, k.band, LEICHT, 'zu_schwer')]
  assert.equal(weg(k.alle, zweimal), k.rudern.id, 'nicht der schwerere Schritt')
  const tageDavor = [t5, t6, t7, t8].map(t => ein(t, k.rudern, REG()))
  assert.equal(weg(k.alle, [...zweimal, ...tageDavor.slice(0, 2)]), k.rudern.id)
  assert.equal(weg(k.alle, [...zweimal, ...tageDavor]), k.negativ.id, 'nach vier neuen Tagen ein Versuch mit dem nächsten')
  // Gibt es eine gleich schwere Übung, kommt sie nach zwei Tagen vorher dran
  const quer = uebung('UEB-000306', { grund_id: 'GRU-027', level: 2 })
  assert.equal(weg([...k.alle, quer], [...zweimal, ...tageDavor.slice(0, 2)]), quer.id)
  // Gar nichts Leichteres: Der Weg pausiert, der Coach wählt die Bewegung wie ohne Zielübung
  const ohne = k.alle.filter(u => u !== k.rudern), nur = [ein(t3, k.band, LEICHT, 'zu_schwer'), ein(t4, k.band, LEICHT, 'zu_schwer')]
  assert.equal(weg(ohne, nur), undefined)
  // Was seitdem mindestens so schwer gelungen ist, zählt mehr als der alte Fehlschlag
  assert.equal(weg(k.alle, [...zweimal, ein(t5, k.negativ, REG(), 'zu_einfach'), ein(t6, k.negativ, REG(), 'zu_einfach')]), k.klimm.id)
})

// ---- Termine und Meldungen ----
const bouldern = (mehr) => ({ id: 'b', art: 'bouldern', datum: '2026-12-14', beginn: null, ende: null, status: 'stattgefunden', intensitaet: null, gemeldet_am: null, ...mehr })
test('Bouldern erst Tage später bestätigt: Die Frist beginnt am Folgetag, nicht mit dem Tippen; am selben Abend und in der Nacht gilt die Meldung', () => {
  const zug = uebung('UEB-000311'), ab = (s) => plan([zug], { profil: { bouldern: true }, sporttage: [s] }).bereiche_ab?.find(b => b.bereich === 'zug')?.ab
  const folgetag = '2026-12-17T23:00:00.000Z' // Dienstag 0 Uhr und 72 Stunden
  assert.equal(ab(bouldern({ status: 'geplant' })), folgetag, 'ungeklärt')
  assert.equal(ab(bouldern({ gemeldet_am: '2026-12-16T17:00:00Z' })), folgetag, 'am Mittwoch mit „Ja“ beantwortet')
  assert.equal(ab(bouldern({ gemeldet_am: '2026-12-14T20:00:00+01:00' })), '2026-12-17T15:00:00.000Z', 'am Montagabend gemeldet, vier Stunden Spielraum')
  assert.equal(ab(bouldern({ gemeldet_am: '2026-12-15T01:30:00+01:00' })), '2026-12-17T20:30:00.000Z', 'in der Nacht danach')
  const lauf = (gemeldet_am) => C.belastungsereignisse({ sporttage: [bouldern({ art: 'andere', bereiche: ['beine'], gemeldet_am })], katalog: new Map(), jetzt: JETZT, zone: ZONE })[0]
  assert.equal(C.endgrenze(lauf('2026-12-16T10:00:00+01:00')), Date.parse('2026-12-15T00:00:00+01:00')); assert.equal(C.endgrenze(lauf('2026-12-14T10:00:00+01:00')), Date.parse('2026-12-14T10:00:00+01:00'))
})

test('Geplante andere Aktivität heute ohne Uhrzeit: Ihre Bereiche bleiben frei, bis sie eingetragen ist; Leichtes und anderes geht', () => {
  const beine = uebung('UEB-000321', { primaer: ['quadrizeps'], grund_id: 'GRU-001' }), brust = uebung('UEB-000322', { primaer: ['brust'], grund_id: 'GRU-014' }), dehnen = uebung('UEB-000323', { grund_id: 'GRU-086', art: 'Beweglichkeit', primaer: ['beinbeuger'], pr: { klasse: 'leicht' } })
  const einheiten = [ein('2026-12-10T18:00:00+01:00', beine, REG()), ein('2026-12-10T19:00:00+01:00', brust, REG())], tour = (mehr) => [{ id: 's', art: 'andere', name: 'Bergtour', datum: '2026-12-16', beginn: null, status: 'geplant', intensitaet: 'sehr_fordernd', bereiche: ['beine'], ...mehr }]
  const am = (jetzt, sporttage) => ids(plan([beine, brust, dehnen], { jetzt, einheiten, sporttage, ziele: [ziel('kraft'), ziel('beweglichkeit', 2)] }))
  assert.ok(!am('2026-12-15T10:00:00+01:00', tour()).includes(beine.id), 'am Vortag')
  assert.deepEqual(am('2026-12-16T08:00:00+01:00', tour()).sort(), [brust.id, dehnen.id])
  assert.ok(am('2026-12-16T18:00:00+01:00', tour({ beginn: '2026-12-16T09:00:00+01:00' })).includes(beine.id), 'mit Uhrzeit ist sie danach vorbei')
})

test('Die Reihenfolge der gespeicherten Sporttage ändert keine Erklärung: Es steht der nächste Termin da', () => {
  const zug = uebung('UEB-000331'), zeile = (id, datum, status) => ({ id, daten: { art: 'bouldern', datum, beginn: null, ende: null, status, intensitaet: null, gemeldet_am: null } })
  const z = (sporttag) => ({ profil: [{ id: 'p', daten: { bouldern: true, erfahrung: 'etwas' } }], ziel: [{ id: 'z', daten: ziel('kraft') }], sporttag })
  const e = (sporttag) => C.entscheide(C.eingabeAusZeilen(z(sporttag), { uebungen: [zug], verfuegbar: [zug.id], version: '1', jetzt: JETZT, zone: ZONE, anfrage: { aktion: 'vorschlag', minuten: 30, heute: {} } }))
  const war = zeile('a', '2026-12-15', 'stattgefunden'), bald = zeile('b', '2026-12-18', 'geplant'), spaeter = zeile('c', '2026-12-19', 'geplant')
  assert.equal(e([war, spaeter, bald]).zwischen.termin, '2026-12-18')
  assert.deepEqual(e([spaeter, bald, war]), e([war, bald, spaeter]))
})

test('„Heute gebouldert“ unterbricht nur eine Einheit, die wirklich läuft', () => {
  const e = (begonnen_am) => ({ id: begonnen_am, begonnen_am, beendet_am: null, uebungen: [{ antwort: 'erledigt', saetze: 2 }] }), folgen = (x, jetzt = JETZT) => C.boulderMeldungFolgen({ einheiten: [e(x)], jetzt, zone: ZONE })
  assert.deepEqual(folgen('2026-12-06T18:00:00+01:00'), { zurueckziehen: [], pausieren: [], erhalten: 0 }, 'seit zehn Tagen vergessen')
  assert.equal(folgen('2026-12-16T08:00:00+01:00').erhalten, 1)
  assert.equal(folgen('2026-12-15T22:30:00+01:00', '2026-12-16T01:00:00+01:00').erhalten, 1, 'über Mitternacht')
})

// ---- Tests ----
test('Tests: Heimvariante der hohen Tritte achtet auf Beschwerden; Hängen am Griffbrett erst für Erwachsene, auch beim Vorschlag', () => {
  const mit = (profil) => Object.fromEntries(plan([], { aktion: 'test', profil: { bouldern: true, ...profil }, testauswahl: ['zusatz_A6', 'zusatz_B1', 'zusatz_B3', 'zusatz_B5', 'zusatz_B6', 'zusatz_B7'] }).aufgaben.map(a => [a.test.slice(7), a.moeglich || a.grund]))
  assert.deepEqual(mit({}), { A6: true, B3: true, B5: true, B6: true, B7: true }, 'reine Beobachtungen prüft niemand')
  assert.deepEqual(mit({ beschwerden: ['B-G'] }).B3, 'beschwerde'); assert.equal(mit({ beschwerden: ['B-G'] }).A6, true)
  const jung = mit({ geburtsjahr: 2008 })
  assert.deepEqual([jung.B5, jung.B6, jung.B7], [true, 'alter', 'alter']); assert.equal(mit({ geburtsjahr: 2007 }).B6, true)
  const codes = (geburtsjahr) => C.zusatzVorschlag({ ziele: [ziel('bouldern')], verfuegbar: ['UEB-001053', 'UEB-000344'], zuordnung: C.ZUSATZTESTS, profil: { bouldern: true, geburtsjahr }, heute: '2026-12-16' }).vorschlag.map(x => x.code)
  assert.ok(codes(1990).includes('B6')); assert.deepEqual(codes(2010).filter(x => ['B5', 'B6', 'B7'].includes(x)), ['B5'])
  // Ein freier Griffblock einer eigenen Einheit bekommt denselben Hinweis wie eine Übung am Griffbrett
  const frei = (geburtsjahr) => plan([], { profil: { bouldern: true, geburtsjahr }, pruefen: [], pruefen_griff_frei: true }).eignung['frei:griff']
  assert.deepEqual([frei(2010).sperrt, frei(2010).hinweise.map(h => h.schluessel), frei(1990).hinweise], [false, ['einheiten.eignung.alter'], []])
  const texte = JSON.parse(readFileSync(new URL('../web/sprachen/de.json', import.meta.url), 'utf8'))
  for (const g of ['beschwerde', 'schonen', 'alter', 'bouldern', 'termin', 'muede', 'bereich']) assert.ok(texte['tests.gesperrt.' + g], g)
})

// ---- Einheit, eigene Einheit, Suche ----
test('Keine Übung zweimal in einer Einheit, auch nicht als leichterer Ersatz einer anderen', () => {
  const l = uebung('UEB-000341', { grund_id: 'GRU-044', primaer: ['bauch'], level: 2, vor: ['UEB-000342'] }), s = uebung('UEB-000342', { grund_id: 'GRU-040', primaer: ['bauch'], level: 3 })
  const r = plan([l, s, uebung('UEB-000343', { grund_id: 'GRU-001', primaer: ['quadrizeps'] })], { minuten: 60, profil: { bouldern: false, erfahrung: 'erfahren' }, einheiten: [ein('2026-12-10T18:00:00+01:00', l, LEICHT), ein('2026-12-12T18:00:00+01:00', s, LEICHT, 'zu_schwer')] })
  assert.ok(ids(r).includes(l.id)); assert.equal(new Set(ids(r)).size, ids(r).length, ids(r).join())
})

test('Ein Satz mit 0 zählt auch für Haltezeit und Gewicht nicht', () => {
  assert.equal(E.bestaetigtesSoll({ saetze: 3, dauer_s: 20 }, [20, 20, 0].map((dauer_s, i) => ({ nr: i + 1, dauer_s }))).dauer_s, 20)
  const kg = E.bestaetigtesSoll({ saetze: 3, wiederholungen: 8, last_kg: 20 }, [[8, 20], [8, 20], [0, 5]].map(([wiederholungen, last_kg], i) => ({ nr: i + 1, wiederholungen, last_kg })))
  assert.deepEqual([kg.saetze, kg.wiederholungen, kg.last_kg], [3, 8, 20])
})

test('Suche: Jedes Wort eines Übungsnamens findet die Übung selbst', { skip: ohneKatalog }, () => {
  const fehlt = JSON.parse(readFileSync(KATALOG_DATEI, 'utf8')).filter(d => d.ordnung?.liste === 'Auswahl').flatMap(d => d.name.split(/[^A-Za-zÄÖÜäöüß0-9]+/).filter(w => w.length > 3 && !(suchrang({ id: d.id, name: d.name }, w) > 0)).map(w => w + ': ' + d.name))
  assert.deepEqual(fehlt, [])
})

test('Einmal schon leicht zu schwer: Die Übung setzt vier Wochen aus, dann kommt sie wieder; beim zweiten Mal ist sie zurückgestellt', () => {
  const u = uebung('UEB-000351', { grund_id: 'GRU-001', primaer: ['quadrizeps'] }), z = uebung('UEB-000352', { grund_id: 'GRU-027' }), schwer = (t) => ein(t, u, LEICHT, 'zu_schwer')
  const am = (tag, ...einheiten) => plan([u, z], { jetzt: tag + 'T18:00:00+01:00', einheiten })
  assert.ok(!ids(am('2026-11-28', schwer('2026-11-01T18:00:00+01:00'))).includes(u.id), 'nach 27 Tagen noch nicht')
  assert.deepEqual([block(am('2026-12-02', schwer('2026-11-01T18:00:00+01:00')), u).stufe, block(am('2026-12-02', schwer('2026-11-01T18:00:00+01:00')), u).vorgabe], ['leicht', [5]])
  const r = am('2027-01-20', schwer('2026-11-01T18:00:00+01:00'), schwer('2026-12-02T18:00:00+01:00'))
  assert.ok(!ids(r).includes(u.id)); assert.equal(r.ausgeschlossen.zurueckgestellt.anzahl, 1)
  // Leichteres geht vor
  const l = uebung('UEB-000353', { grund_id: 'GRU-002', primaer: ['quadrizeps'], level: 1 })
  assert.ok(ids(plan([u, z, l], { jetzt: '2026-12-02T18:00:00+01:00', einheiten: [schwer('2026-11-01T18:00:00+01:00')] })).includes(l.id))
})

test('Zwei Schritte zur Wahl: Jeder Knopf sagt, was sich ändert, und beide lesen sich verschieden', async () => {
  const de = readFileSync(new URL('../web/sprachen/de.json', import.meta.url), 'utf8')
  registerHooks({ resolve: (n, k, weiter) => (n === 'ks:sprachen' ? { url: 'ks:sprachen', shortCircuit: true } : weiter(n, k)), load: (u, k, weiter) => (u === 'ks:sprachen' ? { format: 'module', source: `export default { de: ${de} }`, shortCircuit: true } : weiter(u, k)) })
  const { schritteText, stufeText } = await import('../web/src/worte.js'), heute = REG(12, 2, { last_kg: 20 })
  assert.deepEqual(schritteText(heute, [{ ...REG(9, 2, { last_kg: 20 }), wdh_saetze: [9, 8] }, REG(8, 2, { last_ab: 20 })]), ['9 + 8 Wdh.', 'mehr als 20 kg'])
  assert.deepEqual(schritteText(heute, [{ stufe: 'hoch', saetze: 3, wiederholungen: 6, last_ab: 20 }, REG(8, 2, { last_ab: 20 })]), ['3 × 6 Wdh.', '2 × 8 Wdh.'])
  // Verschiedene Sätze einzeln (nicht „2 × 9 + 8“), gleiche zusammen
  assert.deepEqual([[9, 8], [9, 9]].map(wdh_saetze => stufeText({ ...REG(9), wdh_saetze })), ['9 + 8 Wdh.', '2 × 9 Wdh.'])
})

// ---- Mit dem mitgelieferten Katalog: mehrere Wochen nach den eigenen Vorschlägen ----
const katalogZeilen = () => JSON.parse(readFileSync(KATALOG_DATEI, 'utf8')).filter(d => d.ordnung?.liste === 'Auswahl').map(d => ({ id: d.id, name: d.name, grund_id: d.ordnung.grund_id, grunduebung: d.ordnung.grunduebung, level: d.level,
  animation: null, geraet: d.umgebung?.geraet, muskeln_primaer: d.muskeln?.primaer || [], muskeln_sekundaer: d.muskeln?.sekundaer || [], coach: C.coachMerkmale(d), waehlbar: true }))
/** Termine der Reihe nach planen, wie vorgeschlagen (Vorgewähltes übernommen) ausführen und mit „Erledigt“ beantworten. */
function verlauf(katalog, beginne, mehr) {
  const einheiten = [], plaene = []
  for (const beginn of beginne) {
    const r = plan(katalog, { ...mehr, einheiten, jetzt: beginn })
    plaene.push(r)
    if (r.art !== 'VORSCHLAG') continue
    einheiten.push({ id: 'e' + beginn, quelle: 'coach', begonnen_am: beginn, beendet_am: new Date(Date.parse(beginn) + r.einheit.minuten * 60000).toISOString(), uebungen: r.einheit.uebungen.map((b, i) => {
      const soll = b.angebot_vorgewaehlt ? b.angebot_soll : b.soll
      return { id: `e${beginn}-${i}`, uebung_id: b.uebung_id, soll, saetze: soll.saetze || 1, antwort: 'erledigt', rueckmeldung_am: beginn, angebot: b.angebot_vorgewaehlt ? { von: b.vorgabe, zu: b.angebot, art: b.angebot_art, angenommen: true } : null }
    }) })
  }
  return plaene
}
const abende = (n, schritte) => Array.from({ length: n }, (_, i) => C.datumPlus('2026-09-07', Math.floor(i / schritte.length) * 7 + schritte[i % schritte.length]) + 'T18:00:00+02:00')

test('Griffbrett: nie neben weiterer fordernder Griffarbeit, beides wechselt sich ab, und kein Griff löst einen anderen von allein ab', { skip: ohneKatalog }, () => {
  const zeilen = katalogZeilen(), je = new Map(zeilen.map(u => [u.id, u]))
  const katalog = zeilen.filter(u => u.coach.griff_haupt || ['none', 'lat_pulldown'].includes(u.geraet) || /Latzug/.test(u.name))
  const plaene = verlauf(katalog, abende(36, [0, 3]), { minuten: 45, ziele: [ziel('bouldern')], profil: { erfahrung: 'regelmaessig', bouldern: true, auflagen: ['A-FINGER', 'A-ANLEITUNG', 'A-VORSTUFE', 'A-ABLAGE'] } })
  const fordert = (b) => (b.angebot_vorgewaehlt ? b.angebot_soll : b.soll).stufe
  let mitFinger = 0, mitZug = 0
  for (const r of plaene) {
    const griff = r.einheit.uebungen.filter(b => C.klassenBei(je.get(b.uebung_id).coach, fordert(b)).has('finger_griff'))
    const haupt = griff.filter(b => je.get(b.uebung_id).coach.griff_haupt)
    assert.ok(!haupt.length || griff.length === 1, r.einheit.uebungen.map(b => b.name).join(' + '))
    mitFinger += haupt.length ? 1 : 0; mitZug += r.einheit.uebungen.some(b => b.muster === 'zug') ? 1 : 0
  }
  assert.ok(mitFinger >= 6 && mitZug >= 6, `Griff ${mitFinger}, Zug ${mitZug} von ${plaene.length}`)
  const finger = [...new Set(plaene.flatMap(r => r.einheit.uebungen).filter(b => je.get(b.uebung_id).coach.arbeit === 'finger').map(b => b.uebung_id))]
  assert.ok(finger.length <= 1, 'derselbe Hang bleibt, bis die Person einen anderen wählt: ' + finger.join(', '))
})

test('Zielübung eines Nebenziels: in langen Einheiten so oft wie in kurzen, und unter 30 Minuten einmal in der Woche', { skip: ohneKatalog }, () => {
  const zeilen = katalogZeilen()
  const profil = { erfahrung: 'etwas', bouldern: false, auflagen: ['A-VORSTUFE', 'A-ANLEITUNG', 'A-ABLAGE'] }, ziele = [ziel('kraft'), ziel('eigenes', 2, { uebung_id: 'UEB-000043', fokus: [] })]
  for (const [minuten, mindestens] of [[20, 6], [30, 10], [45, 10], [60, 10]]) {
    const plaene = verlauf(zeilen, abende(16, [0, 3]), { minuten, profil, ziele })
    const n = plaene.filter(r => r.einheit.uebungen.some(b => b.zielweg?.ziel === 'z2')).length
    assert.ok(n >= mindestens, `${minuten} min: ${n} von 16`)
  }
})

test('„Heute lieber ruhig“ bringt nichts Neues; nach einem Neubeginn heißt Bekanntes nicht „neu“', () => {
  const zug = uebung('UEB-000301', { grund_id: 'GRU-027' }), beine = uebung('UEB-000302', { grund_id: 'GRU-001', primaer: ['quadrizeps'] }), druck = uebung('UEB-000303', { grund_id: 'GRU-012', primaer: ['brust'] })
  const einheiten = tage(4).map((t, i) => ein(t, zug, i ? REG() : LEICHT)), alle = [zug, beine, druck]
  assert.ok(ids(plan(alle, { einheiten })).length > 1, 'sonst kommt Neues dazu')
  assert.deepEqual(ids(plan(alle, { einheiten, heute: { ruhig: true } })), [zug.id])
  assert.ok(ids(plan(alle, { heute: { ruhig: true } })).length, 'wer noch nichts gemacht hat, bekommt trotzdem etwas')
  const neu = plan(alle, { einheiten, zustand: { ...zustand(['abschnitt', { ab: '2026-12-14T08:00:00Z' }]) } })
  assert.equal(block(neu, zug).art, 'kennenlernen'); assert.equal(block(neu, zug).neubeginn, true)
  assert.equal(block(neu, beine)?.neubeginn, undefined)
})

test('Ausdauer nach „Zu schwer“: erst nach zwei bestätigten Tagen wieder länger', { skip: ohneKatalog }, () => {
  const rad = katalogZeilen().find(u => u.coach.art === 'ausdauer' && u.coach.dosierung?.messgroesse === 'dauer_min')
  const T = (t, min, antwort) => ein(t, rad, { stufe: min >= 15 ? 'regulaer' : 'leicht', saetze: 1, dauer_s: min * 60 }, antwort)
  const [a, b, c] = tage(3), mit = (einheiten) => block(plan([rad], { einheiten, ziele: [ziel('ausdauer')] }), rad)
  assert.equal(mit([T(a, 15, 'zu_schwer'), T(b, 5)]).angebot, undefined)
  assert.ok(mit([T(a, 15, 'zu_schwer'), T(b, 5), T(c, 5)]).angebot)
})

test('Tests: Zwei ermüdende Zusatzaufgaben für dieselben Bereiche folgen nicht im selben Durchgang; die zweite Seite und anderes schon', () => {
  const zeile = (test, mehr = {}) => ({ id: test, durchgang_id: 'd', test, seite: null, wert: 5, einheit: 'wdh', status: 'abgeschlossen', gemessen_am: '2026-12-16T17:50:00+01:00', bedingungen: {}, ...mehr })
  const frage = (tests, testauswahl) => plan([], { aktion: 'test', durchgang_id: 'd', testauswahl, tests }).aufgaben
  const [b5] = frage([zeile('zusatz_A2')], ['zusatz_B5'])
  assert.equal(b5.moeglich, false); assert.equal(b5.grund, 'bereich'); assert.equal(b5.ab, '2026-12-18T12:50:00.000Z')
  assert.equal(frage([zeile('zusatz_B5', { seite: 'links' })], ['zusatz_B5'])[0].moeglich, true)
  assert.equal(frage([zeile('wandliegestuetz', { bedingungen: { anstrengung: 'schwer' } })], ['aufstehen_30s'])[0].moeglich, true)
})
