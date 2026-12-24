// Paket A (Einheiten): gemeinsam/einheiten.js und der Prüfmodus des Coachs für „Heute verwenden“ (ohne Datenbank).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as E from '../gemeinsam/einheiten.js'
import * as C from '../gemeinsam/coach/index.js'
import { geprueft } from './hilfe.js'

test('Feste Satzkennung: gleich für denselben Vorgang, verschieden je Satz und Seite, gültige UUID', async () => {
  const eu = '01900000-0000-7000-8000-000000000001'
  const a = await E.satzId(eu, 1, null), b = await E.satzId(eu, 1, null)
  assert.equal(a, b)
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  const alle = new Set([a, await E.satzId(eu, 2), await E.satzId(eu, 1, 'links'), await E.satzId(eu, 1, 'rechts'), await E.satzId(eu.replace(/1$/, '2'), 1)])
  assert.equal(alle.size, 5)
})

test('Start: Übungen mit Blockindex und Hinweisen davor als Notiz', () => {
  const b = [{ art: 'hinweis', text: 'Seite 4' }, { art: 'uebung', name: 'A' }, { art: 'pause', dauer_s: 60 }, { art: 'hinweis', text: ' ' }, { art: 'uebung', name: 'B' }]
  assert.deepEqual(E.uebungenAusBloecken(b).uebungen.map(x => [x.block, x.b.name, x.notiz]), [[1, 'A', 'Seite 4'], [4, 'B', null]])
})

test('Start: Pause vor einer Übung und Hinweise am Schluss gehen nicht verloren; ein Teil der Vorlage behält seine Stellen', () => {
  const b = [{ art: 'pause', dauer_s: 30 }, { art: 'hinweis', text: 'Seite 4' }, { art: 'uebung', name: 'A' }, { art: 'pause', dauer_s: 200 }, { art: 'pause', dauer_s: 100 }, { art: 'uebung', name: 'B' }, { art: 'pause', dauer_s: 60 }, { art: 'hinweis', text: 'Matten wegräumen' }, { art: 'hinweis', text: 'Dehnen' }]
  const aus = E.uebungenAusBloecken(b, { stelle: i => i + 10, pause: s => `Vorher ${s} s Pause` })
  assert.deepEqual(aus.uebungen.map(x => [x.block, x.notiz]), [[12, 'Vorher 30 s Pause · Seite 4'], [15, 'Vorher 300 s Pause']])
  assert.equal(aus.schluss, 'Matten wegräumen\nDehnen')
  assert.deepEqual(E.uebungenAusBloecken([]), { uebungen: [], schluss: null })
})

test('Bestätigtes Soll: schwächere Seite, kleinste Last, Intervall als Hänge', () => {
  const soll = { saetze: 3, wiederholungen: 8, last_kg: 10, pause_s: 90 }
  assert.deepEqual(E.bestaetigtesSoll(soll, []), soll)
  const s = [{ nr: 1, wiederholungen: 8, last_kg: 10 }, { nr: 2, wiederholungen: 6, last_kg: 12.5 }]
  assert.deepEqual(E.bestaetigtesSoll(soll, s), { saetze: 3, wiederholungen: 8, wdh_saetze: [8, 6, 6], last_kg: 10, pause_s: 90 }, 'der dritte, nicht eingetragene Satz gilt wie geplant, höchstens wie der schwächste')
  assert.deepEqual(E.bestaetigtesSoll(soll, [{ nr: 1, wiederholungen: 8, last_kg: 10 }, { nr: 2, wiederholungen: 0, last_kg: 10 }]), { ...soll }, 'ein Satz mit 0 zählt nicht')
  assert.deepEqual(E.bestaetigtesSoll(soll, [...Array(22)].map((_, i) => ({ nr: i + 1, wiederholungen: i % 2 ? 8 : 6 }))).wdh_saetze.length, 20, 'höchstens 20 Sätze')
  const seiten = [{ nr: 1, seite: 'links', wiederholungen: 7 }, { nr: 1, seite: 'rechts', wiederholungen: 6 }]
  assert.deepEqual(E.bestaetigtesSoll({ saetze: 2, wiederholungen: 8, seitenweise: true, pause_s: 60 }, seiten), { saetze: 2, wiederholungen: 6, seitenweise: true, pause_s: 60 })
  const griff = { saetze: 2, dauer_s: 7, intervall: { haenge: 6, entlastung_s: 3 } }
  assert.deepEqual(E.bestaetigtesSoll(griff, [{ nr: 1, wiederholungen: 6, dauer_s: 7 }, { nr: 2, wiederholungen: 4, dauer_s: 7 }]).intervall, { haenge: 4, entlastung_s: 3 })
})

const vorlage = {
  fassung: 3,
  bloecke: [
    { art: 'uebung', uebung_quelle: 'katalog', uebung_id: 'UEB-000001', name: 'Latzug', soll: { saetze: 2, wiederholungen: 8 } },
    { art: 'pause', dauer_s: 60 },
    { art: 'uebung', uebung_quelle: 'katalog', uebung_id: 'UEB-000002', name: 'Rudern', soll: { saetze: 2, wiederholungen: 10 } },
    { art: 'uebung', uebung_quelle: 'frei', name: 'Gehen', soll: { saetze: 1, dauer_s: 300 } }
  ]
}
const eu = (id, block, d = {}) => ({ id, daten: { uebung_quelle: 'katalog', uebung_id: vorlage.bloecke[block].uebung_id, name: vorlage.bloecke[block].name, soll: vorlage.bloecke[block].soll, reihenfolge: block, heute: { block }, ...d } })

test('Wiederholen: bestätigte Istwerte und getauschte Ausführung; „Zu schwer“, Ausgelassenes und andere Fassung ändern nichts', () => {
  const letzte = {
    vorlage_version: 3,
    uebungen: [eu('a', 0), eu('b', 2, { uebung_id: 'UEB-000009', name: 'Rudern breit', soll: { saetze: 1, wiederholungen: 6 }, heute: { block: 2, verworfen: ['UEB-000002'] } }),
      { id: 'c', daten: { uebung_quelle: 'frei', uebung_id: null, name: 'Gehen', soll: { saetze: 1, dauer_s: 300 }, heute: { block: 3, ausgelassen: true } } }],
    saetze: [{ daten: { einheit_uebung_id: 'a', nr: 1, wiederholungen: 9 } }, { daten: { einheit_uebung_id: 'a', nr: 2, wiederholungen: 9 } }],
    rueckmeldungen: new Map([['a', 'zu_einfach'], ['b', 'erledigt'], ['c', 'erledigt']])
  }
  const p = E.wiederholenPlan(vorlage, letzte)
  assert.deepEqual(p.aenderungen.map(x => [x.index, x.art]), [[0, 'werte'], [2, 'tausch']])
  assert.deepEqual(p.bloecke[0].soll, { saetze: 2, wiederholungen: 9 })
  assert.equal(p.bloecke[2].uebung_id, 'UEB-000009'); assert.deepEqual(p.bloecke[2].soll, { saetze: 1, wiederholungen: 6 })
  assert.deepEqual(p.bloecke[3], vorlage.bloecke[3], 'ausgelassen bleibt')
  assert.deepEqual(vorlage.bloecke[0].soll, { saetze: 2, wiederholungen: 8 }, 'die Vorlage selbst bleibt unverändert')
  const schwer = { ...letzte, rueckmeldungen: new Map([['a', 'zu_schwer'], ['b', 'zu_schwer']]) }
  assert.equal(E.wiederholenPlan(vorlage, schwer), null)
  assert.equal(E.wiederholenPlan(vorlage, { ...letzte, vorlage_version: 2 }), null, 'andere Fassung')
  assert.equal(E.wiederholenPlan(vorlage, null), null)
})

test('Dauer der ganzen Einheit und kurze Version (Beispiel 06_Eigene_Einheiten: 17 → 9 Minuten)', () => {
  const b = [{ art: 'uebung', soll: { saetze: 2, wiederholungen: 6, pause_s: 90 } }, { art: 'hinweis', text: 'Kabel umstecken' }, { art: 'uebung', soll: { saetze: 2, wiederholungen: 6, pause_s: 90 } }]
  assert.deepEqual(E.vorlageDauer(b), { minuten: 17, offen: [] })
  const k = E.kurzeVersion(b, 14)
  assert.deepEqual(k.entfernt, [1, 2]); assert.equal(k.minuten, 9); assert.equal(k.bloecke.length, 1)
  assert.equal(E.kurzeVersion(b, 25), null, 'passt schon')
  assert.equal(E.kurzeVersion(b, 8), null, 'auch die erste allein passt nicht: keine kurze Version')
  assert.deepEqual(E.vorlageDauer([{ art: 'uebung', soll: { saetze: 2 } }, { art: 'pause', dauer_s: 120 }]).offen, [0])
  assert.deepEqual(E.vorlageDauer([]), { minuten: 0, offen: [] })
})

test('Widersprüche: 0 Wiederholungen ist keine Arbeitsaufgabe, 0 kg schon; Intervall, Griff und Seite', () => {
  assert.deepEqual(E.widersprueche({ saetze: 2, wiederholungen: 0 }), ['null_wdh'])
  assert.deepEqual(E.widersprueche({ saetze: 2, wiederholungen: 8, last_kg: 0 }), [])
  assert.deepEqual(E.widersprueche({ saetze: 3, wdh_saetze: [8, 6] }), ['wdh_saetze'])
  assert.deepEqual(E.widersprueche({ saetze: 1, intervall: { haenge: 6, entlastung_s: 0 } }), ['intervall_ohne_haltezeit', 'intervall_ohne_entlastung'])
  assert.deepEqual(E.widersprueche({ saetze: 1, dauer_s: 7, griff: 'lb_m_27' }), ['griff_ohne_seite'])
  assert.deepEqual(E.widersprueche({ saetze: 1, dauer_s: 7, griff: 'lb_m_27', board_seite: 1 }), ['griff_falsche_seite'])
  assert.deepEqual(E.widersprueche({ saetze: 1, dauer_s: 7, griff: 'lb_m_27', board_seite: 4, neigung_grad: 0 }), [])
  for (const [s, l] of Object.entries(E.GRIFFE)) assert.ok(l.length && Number(s) >= 1 && Number(s) <= 4)
})

test('Tausch: dieselbe Grundübung zuerst, dann gleiche Bereiche; nie im Kreis; Soll ohne geerbte Last', () => {
  const m = (bereiche, klasse = 'regulaer', dosierung = null) => ({ bereiche, klasse, dosierung })
  const zeilen = [
    { id: 'U1', grund_id: 'G1', level: 2, merkmale: m(['zug']) }, { id: 'U2', grund_id: 'G1', level: 3, merkmale: m(['zug']) },
    { id: 'U3', grund_id: 'G1', level: 1, merkmale: m(['zug']) }, { id: 'U4', grund_id: 'G2', level: 2, merkmale: m(['zug']) },
    { id: 'U5', grund_id: 'G3', level: 2, merkmale: m(['zug', 'schulter']) }, { id: 'U6', grund_id: 'G4', level: 2, merkmale: m(['zug'], 'leicht') }
  ]
  // Eine andere Klasse (U6) ist kein Ersatz; „ähnlich“ (U5: derselbe Hauptbereich) steht hinter denselben Bereichen.
  assert.deepEqual(E.tauschKandidaten(zeilen[0], zeilen), ['U3', 'U2', 'U4', 'U5'])
  assert.deepEqual(E.tauschKandidaten(zeilen[0], zeilen, { verworfen: ['U3', 'U4'] }), ['U2', 'U5'])
  assert.deepEqual(E.tauschKandidaten(zeilen[0], zeilen, { stufen: ['ziel'] }), ['U6'], 'nur dieselbe Zielart')
  const dos = { messgroesse: 'wiederholungen', stufen: { leicht: { saetze: [2, 3], bereich: [5, 8], pause_s: 90 } } }
  assert.deepEqual(E.tauschSoll({ merkmale: m(['zug'], 'regulaer', dos) }, { saetze: 3, wiederholungen: 10, last_kg: 20 }), { stufe: 'leicht', saetze: 1, wiederholungen: 5 })
  assert.deepEqual(E.tauschSoll({}, { saetze: 3, wiederholungen: 10, last_kg: 20, stufe: 'regulaer' }), {}, 'ohne Dosierung keine geerbte Menge')
})

test('Zu schwer: übrige offene Übungen mit denselben Bereichen; leichte und freie bleiben', () => {
  const mm = { a: { bereiche: ['zug', 'finger_griff'], klasse: 'regulaer' }, b: { bereiche: ['finger_griff'], klasse: 'hoch' }, c: { bereiche: ['beine'], klasse: 'regulaer' }, d: { bereiche: ['zug'], klasse: 'leicht' } }
  const r = E.zuSchwerBetroffen({ id: 'a' }, [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'frei' }], (x) => mm[x.id] || null)
  assert.deepEqual(r, ['b'])
  assert.deepEqual(E.zuSchwerBetroffen({ id: 'frei' }, [{ id: 'b' }], (x) => mm[x.id] || null), [])
})

test('Neue Fassung aus dem offenen Rest', () => {
  const us = [eu('a', 0), eu('b', 2, { heute: { block: 2, ausgelassen: true } }), { id: 'c', daten: { uebung_quelle: 'frei', uebung_id: null, name: 'Gehen', soll: {}, reihenfolge: 3, heute: { block: 3 } } },
    { id: 'd', daten: { uebung_quelle: 'frei', uebung_id: null, name: 'Seilspringen', soll: { saetze: 1, dauer_s: 120 }, reihenfolge: 4, heute: {} } }]
  // a ist abgeschlossen (bleibt wie in der Vorlage), b heute ausgelassen (fällt weg), c abgeschlossen, d frei dazu (offen, ans Ende).
  const neu = E.neueFassungBloecke(vorlage, us, new Map([['a', 'zu_schwer'], ['c', 'erledigt']]))
  assert.deepEqual(neu.map(b => b.art + ':' + (b.name || '')), ['uebung:Latzug', 'pause:', 'uebung:Gehen', 'uebung:Seilspringen'])
})

// ---------- Prüfmodus des Coachs: je Ausführung ein Grund (Heute verwenden) ----------
let nr = 0
function uebung(id, o = {}) {
  const d = {
    id, art: o.art || 'Kraft', belastungsart: 'Dynamisch mit kontrollierter Umkehr', seite: 'Beidseitig gleichzeitig',
    muskeln: { primaer: o.primaer || ['latissimus'], sekundaer: [], stabilisierend: o.stabil || [] },
    umgebung: { geraet: 'none' }, training: {}, verbindungen: [], sicherheit: { pruefung: 'NICHT_BEWERTET' }, bouldern: { nutzen: 'x' }
  }
  return { id, name: id, grund_id: o.grund_id || 'GRU-' + String(++nr).padStart(3, '0'), level: 1, muskeln_primaer: d.muskeln.primaer, muskeln_sekundaer: [],
    waehlbar: o.waehlbar, coach: C.coachMerkmale(o.pr === 'NICHT_BEWERTET' ? d : geprueft(d, o.pr || {})) }
}
const ZONE = 'Europe/Berlin'
const pruefen = (katalog, ids, mehr = {}) => C.entscheide({
  jetzt: '2026-12-16T18:00:00+01:00', zone: ZONE, aktion: 'vorschlag', minuten: 40, profil: { bouldern: true }, ziele: [],
  sporttage: [], einheiten: [], tests: [], katalog: { version: '1.33', uebungen: katalog }, verfuegbar: katalog.map(u => u.id), pruefen: ids, ...mehr
})

test('Prüfmodus: ohne Ziel möglich; Sicherheitsgründe sperren, ungeprüft/Auflage/ausgeblendet sind Hinweise', () => {
  const a = uebung('UEB-000001'), b = uebung('UEB-000002', { pr: 'NICHT_BEWERTET' }), c = uebung('UEB-000003', { pr: { auflagen: ['A-ANLEITUNG', 'A-HILFE'] } })
  const d = uebung('UEB-000004', { pr: { aus: ['B-S'] } }), f = uebung('UEB-000005', { pr: { pruefung: 'NICHT_FREIGEGEBEN' } }), g = uebung('UEB-000006', { waehlbar: false })
  const katalog = [a, b, c, d, f, g], EIGENE = '0190a0a0-0000-7000-8000-000000000001'
  const r = pruefen(katalog, ['UEB-000001', 'UEB-000002', 'UEB-000003', 'UEB-000004', 'UEB-000005', 'UEB-000006', 'UEB-999999', EIGENE], {
    profil: { bouldern: true, beschwerden: ['B-S'] }, zustand: { ...C.zustandAusZeilen([{ daten: { schluessel: 'ausblenden:' + a.grund_id, daten: { aus: true } } }]) }
  })
  assert.equal(r.art, 'PRUEFUNG')
  const e = r.eignung
  assert.deepEqual([e['UEB-000001'].sperrt, e['UEB-000001'].hinweise.map(h => h.schluessel)], [false, ['einheiten.eignung.ausgeblendet']], 'Familie ausgeblendet: nur Hinweis')
  assert.equal(r.pruefung['UEB-000001'], false, 'automatisch nicht wählbar')
  assert.deepEqual(e['UEB-000002'].hinweise.map(h => h.schluessel), ['einheiten.eignung.ungeprueft', 'einheiten.eignung.dosierung_fehlt'])
  assert.equal(e['UEB-000002'].sperrt, false)
  assert.deepEqual([e['UEB-000003'].sperrt, e['UEB-000003'].hinweise[0].schluessel, e['UEB-000003'].hinweise[0].werte.fehlt], [false, 'einheiten.eignung.auflage', ['A-ANLEITUNG']])
  assert.ok(e['UEB-000003'].hinweise.some(x => x.schluessel === 'einheiten.eignung.hilfe'), 'A-HILFE nur Sicherheitshinweis (L17)')
  assert.deepEqual([e['UEB-000004'].sperrt, e['UEB-000004'].grund.schluessel], [true, 'einheiten.eignung.beschwerde'])
  assert.deepEqual([e['UEB-000005'].sperrt, e['UEB-000005'].grund.schluessel], [true, 'einheiten.eignung.nicht_freigegeben'])
  assert.deepEqual([e['UEB-000006'].sperrt, e['UEB-000006'].hinweise.map(h => h.schluessel)], [false, ['einheiten.eignung.nicht_waehlbar']])
  assert.deepEqual(e['UEB-999999'], { sperrt: true, grund: { schluessel: 'einheiten.eignung.entfallen', werte: {} }, hinweise: [] }, 'nicht (mehr) im Katalog: startet nicht')
  assert.deepEqual(e[EIGENE], { sperrt: false, grund: null, hinweise: [{ schluessel: 'einheiten.eignung.unbekannt', werte: {} }] }, 'eben angelegte eigene Übung')
})

test('Prüfmodus: Tagesentscheid sperrt wie beim Vorschlag (STOPP, Bouldertag); Gerät fehlt sperrt; Hinweis verdeckt keine Sperre', () => {
  const a = uebung('UEB-000011', { pr: { auflagen: ['A-ANLEITUNG'], aus: ['B-S'] } })
  assert.equal(pruefen([a], ['UEB-000011'], { heute: { akute_beschwerden: true } }).art, 'STOPP')
  assert.equal(pruefen([a], ['UEB-000011'], { sporttage: [{ id: 's', art: 'bouldern', datum: '2026-12-16', status: 'stattgefunden', gemeldet_am: '2026-12-16T15:00:00+01:00' }] }).art, 'BOULDERFREIHALTEN')
  const r = pruefen([a], ['UEB-000011'], { profil: { bouldern: true, beschwerden: ['B-S'] } })
  assert.equal(r.eignung['UEB-000011'].sperrt, true, 'Auflage ist nur Hinweis, die Beschwerde dahinter sperrt trotzdem')
  assert.equal(pruefen([a], ['UEB-000011'], { verfuegbar: [] }).eignung['UEB-000011'].grund.schluessel, 'einheiten.eignung.geraet')
  // Normaler Vorschlag: unverändert ohne Ziel kein Vorschlag, und die ausgeblendete Familie fehlt in der Auswahl.
  assert.equal(C.entscheide({ ...pruefen([a], []), pruefen: null, jetzt: '2026-12-16T18:00:00+01:00', zone: ZONE, aktion: 'vorschlag', minuten: 40, ziele: [], katalog: { uebungen: [a] }, verfuegbar: [a.id] }).art, 'ZIEL_ERFRAGEN')
})

test('Vorschlag: ausgeblendete Familie (ausblenden:GRU-…) kommt nicht mehr vor', () => {
  const a = uebung('UEB-000021', { grund_id: 'GRU-321' }), b = uebung('UEB-000022', { grund_id: 'GRU-321' })
  const r = C.entscheide({ jetzt: '2026-12-16T18:00:00+01:00', zone: ZONE, aktion: 'vorschlag', minuten: 40, profil: { bouldern: true }, ziele: [{ id: 'z', art: 'kraft', rang: 1, aktiv: true }],
    sporttage: [], einheiten: [], tests: [], katalog: { version: '1', uebungen: [a, b] }, verfuegbar: [a.id, b.id],
    zustand: C.zustandAusZeilen([{ daten: { schluessel: 'ausblenden:GRU-321', daten: { aus: true } } }]) })
  assert.notEqual(r.art, 'VORSCHLAG')
  assert.equal(r.ausgeschlossen.ausgeblendet.anzahl, 2)
})

test('Überschneidung in der App: Merkmale der Übersicht heißen „merkmale“ (Befund bei Paket A)', () => {
  const m = { bereiche: ['finger_griff', 'zug'], klasse: 'regulaer', griff_haupt: true }
  const katalog = new Map([['UEB-000001', { id: 'UEB-000001', merkmale: m }], ['UEB-000002', { id: 'UEB-000002', merkmale: { ...m, griff_haupt: false } }]])
  const v = { bloecke: [{ art: 'uebung', uebung_quelle: 'katalog', uebung_id: 'UEB-000001' }, { art: 'uebung', uebung_quelle: 'katalog', uebung_id: 'UEB-000002' }] }
  assert.equal(C.vorlagePruefen(v, { katalog, verfuegbar: new Set(['UEB-000001', 'UEB-000002']) }).ueberschneidung.length, 1)
})

test('Prüfmodus: freie Griffblöcke einer Grifftraining-Vorlage zählen als Griffarbeit (Vortag sperrt)', () => {
  const r = C.entscheide({ jetzt: '2026-12-16T18:00:00+01:00', zone: 'Europe/Berlin', aktion: 'vorschlag', minuten: 30, profil: { bouldern: true }, ziele: [],
    sporttage: [{ id: 's', art: 'bouldern', datum: '2026-12-17', status: 'geplant' }], einheiten: [], tests: [], katalog: { uebungen: [] }, verfuegbar: [], pruefen: [], pruefen_griff_frei: true })
  assert.equal(r.art, 'PRUEFUNG')
  assert.deepEqual([r.eignung['frei:griff'].sperrt, r.eignung['frei:griff'].grund.schluessel], [true, 'einheiten.eignung.vortag'])
  const o = C.entscheide({ jetzt: '2026-12-16T18:00:00+01:00', zone: 'Europe/Berlin', aktion: 'vorschlag', minuten: 30, profil: { bouldern: true }, ziele: [],
    sporttage: [], einheiten: [], tests: [], katalog: { uebungen: [] }, verfuegbar: [], pruefen: [], pruefen_griff_frei: true })
  assert.equal(o.eignung['frei:griff'].sperrt, false)
})

test('Noch einmal trainieren: Blöcke aus einer trainierten Einheit mit den bestätigten Werten', () => {
  const u = (id, reihenfolge, daten) => ({ id, daten: { reihenfolge, uebung_quelle: 'katalog', uebung_id: 'UEB-00000' + reihenfolge, name: 'Übung ' + reihenfolge, soll: { saetze: 2, wiederholungen: 8 }, notiz: null, ...daten } })
  const uebungen = [u('c', 3, { heute: { ausgelassen: true } }), u('a', 1, { soll: { saetze: 2, wiederholungen: 8, last_ab: 20 }, notiz: 'Sitz Stufe 4' }), u('b', 2, {}), u('d', 4, { uebung_quelle: 'frei', uebung_id: null, soll: {} })]
  const satz = (eu, nr, wiederholungen, last_kg) => ({ daten: { einheit_uebung_id: eu, nr, seite: null, wiederholungen, last_kg, dauer_s: null } })
  const saetze = [satz('a', 1, 8, 22.5), satz('a', 2, 8, 22.5), satz('b', 1, 5, null)]
  const b = E.bloeckeAusEinheit(uebungen, new Map([['a', 'erledigt'], ['b', 'zu_schwer']]), saetze)
  assert.deepEqual(b.map(x => x.art), ['hinweis', 'uebung', 'uebung', 'uebung'])
  assert.equal(b[0].text, 'Sitz Stufe 4')
  assert.equal(b[1].soll.last_kg, 22.5); assert.equal(b[1].soll.last_ab, undefined)
  assert.deepEqual(b[2].soll, { saetze: 2, wiederholungen: 8 }, '„Zu schwer“: die Vorgabe, nicht der Abbruch')
  assert.ok(!('uebung_id' in b[3])); assert.equal(b[3].uebung_quelle, 'frei')
})

test('„Noch einmal“ nach einer geänderten Dosierung: heutige Menge, Stufe und Messgröße, das Gewicht bleibt; eigene Einheiten bleiben', () => {
  const st = (saetze, bereich, pause_s) => ({ saetze, bereich, pause_s }), coach = { dosierung_seit: '1.36', dosierung: { messgroesse: 'wiederholungen', je_seite: false, stufen: { leicht: st([1, 1], [2, 3], 120), regulaer: st([2, 3], [3, 5], 120), hoch: null } } }
  const katalog = new Map([['UEB-000001', { coach }]]), soll = { stufe: 'hoch', saetze: 3, wiederholungen: 6, pause_s: 180, seitenweise: true, last_kg: 4 }
  const heute = (daten) => E.bloeckeAusEinheit([{ id: 'a', daten: { reihenfolge: 0, uebung_quelle: 'katalog', uebung_id: 'UEB-000001', name: 'X', soll } }], new Map([['a', 'erledigt']]), [], E.sollFuerHeute(daten, katalog))[0].soll
  assert.deepEqual(heute({ quelle: 'coach', katalogstand: '1.34' }), { stufe: 'regulaer', saetze: 3, wiederholungen: 5, pause_s: 120, last_kg: 4 })
  for (const daten of [{ quelle: 'coach', katalogstand: '1.36' }, { quelle: 'vorlage', katalogstand: '1.34' }, { quelle: 'frei', katalogstand: null }]) assert.deepEqual(heute(daten), soll)
  assert.deepEqual(E.sollFuerHeute({ quelle: 'coach', katalogstand: '1.34' }, null)('UEB-000001', soll), soll, 'Katalog noch nicht da')
  // Weniger geschafft als geplant: leichte Stufe mit zwei Sätzen und ihrer Pause; ohne Katalogstand Nachgetragenes nur bei anderer Messgröße
  assert.deepEqual(E.sollFuerHeute({ quelle: 'coach', katalogstand: '1.34' }, katalog)('UEB-000001', { stufe: 'regulaer', saetze: 2, wiederholungen: 2, pause_s: 180 }), { stufe: 'leicht', saetze: 2, wiederholungen: 2, pause_s: 120 })
  const nachgetragen = E.sollFuerHeute({ quelle: 'frei', katalogstand: null }, katalog)('UEB-000001', { saetze: 3, dauer_s: 10 })
  assert.deepEqual([nachgetragen.stufe, nachgetragen.wiederholungen, nachgetragen.dauer_s, nachgetragen.pause_s], ['regulaer', 3, undefined, 120])
  assert.deepEqual(E.sollFuerHeute({ quelle: 'vorlage', katalogstand: null }, katalog)('UEB-000001', { saetze: 3, dauer_s: 10 }), { saetze: 3, dauer_s: 10 }, 'eigene Einheiten bleiben')
  // Zählt eine Methode die Teilbögen fest, passt das Gewicht von damals nicht mehr
  const methode = new Map([['UEB-000001', { coach: { dosierung_seit: '1.36', dosierung: { ...coach.dosierung, stufen: { leicht: st([1, 1], [14, 14], 90), regulaer: st([1, 2], [21, 21], 120), hoch: null } } } }]])
  assert.deepEqual(E.sollFuerHeute({ quelle: 'coach', katalogstand: '1.34' }, methode)('UEB-000001', { stufe: 'regulaer', saetze: 3, wiederholungen: 8, pause_s: 90, last_kg: 20 }), { stufe: 'regulaer', saetze: 1, wiederholungen: 21 })
})
