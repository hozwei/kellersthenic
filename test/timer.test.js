// Timer für Halte- und Intervallfolgen (gemeinsam/timer.js, Fachkonzept 06_Grifftraining): Zeitrechnung, Ablauf mit festen
// Zeiten, Signale, Unterbrechung ohne Nachspielen, Fortsetzen mit neuem Vorlauf, Ergebnis für die Rückmeldung.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from '../gemeinsam/timer.js'

const arten = (soll) => T.phasen(soll).map(p => p.art)
/** Ablauf mit Takten alle 100 ms bis zum Zeitpunkt bis; Signale mit Zeit (ms seit Start). */
function laufen(z, von, bis, opt) {
  const sig = []
  for (let t = von; t <= bis && z.status === 'laeuft'; t += 100) { const r = T.takt(z, t, opt); z = r.z; for (const s of r.signale) sig.push([t, s]) }
  return { z, sig }
}

test('Zeitrechnung: 3 Hänge in 2 Sätzen = 6 Arbeits-, 4 Entlastungsphasen und genau eine Satzpause (06_Grifftraining)', () => {
  const soll = { saetze: 2, dauer_s: 7, pause_s: 180, intervall: { haenge: 3, entlastung_s: 3 } }
  assert.deepEqual(arten(soll), ['vorlauf', 'halten', 'entlasten', 'halten', 'entlasten', 'halten', 'satzpause',
    'vorlauf', 'halten', 'entlasten', 'halten', 'entlasten', 'halten', 'ende'])
  const d = T.dauer(soll)
  assert.equal(d.halten_n, 6); assert.equal(d.entlasten_n, 4); assert.equal(d.satzpausen_n, 1)
  assert.equal(d.arbeit, 42); assert.equal(d.entlastung, 12); assert.equal(d.pausen, 180)
  assert.equal(d.vorlauf, T.VORLAUF_S + T.VORLAUF_NEU_S)
  assert.equal(d.gesamt, 42 + 12 + 180 + 15); assert.equal(d.offen, false)
})

test('Zeitrechnung: Beispiel des Coachs (6 × 7 s, 3 s Entlastung, 4 Sätze, 180 s) und je Seite', () => {
  const soll = { saetze: 4, dauer_s: 7, pause_s: 180, intervall: { haenge: 6, entlastung_s: 3 } }
  const d = T.dauer(soll)
  assert.equal(d.arbeit + d.entlastung + d.pausen, 4 * (6 * 7 + 5 * 3) + 3 * 180)
  const s = T.dauer({ ...soll, seitenweise: true })
  assert.equal(s.halten_n, 48); assert.equal(s.satzpausen_n, 3); assert.equal(s.offen, true, 'Seitenwechsel wartet auf „Bereit“')
  const p = T.phasen({ ...soll, saetze: 1, seitenweise: true })
  assert.deepEqual([...new Set(p.filter(x => x.art === 'halten').map(x => x.seite))], ['links', 'rechts'])
  assert.equal(p.findIndex(x => x.art === 'wechsel'), p.findIndex(x => x.art === 'halten' && x.seite === 'rechts') - 2, 'Wechsel, dann Vorlauf, dann rechts')
})

test('Timerfähig nur mit Haltezeit; Haltezeit ohne Intervall ist ein Hang je Satz; Satzpause ohne Zeit wartet', () => {
  assert.equal(T.timerfaehig({ saetze: 3, wiederholungen: 8 }), false)
  assert.equal(T.timerfaehig({ dauer_s: 0 }), false)
  assert.deepEqual(T.phasen({ saetze: 2 }), [])
  assert.equal(T.dauer({ saetze: 2 }), null)
  assert.deepEqual(arten({ saetze: 2, dauer_s: 30 }), ['vorlauf', 'halten', 'satzpause', 'vorlauf', 'halten', 'ende'])
  assert.equal(T.phasen({ saetze: 2, dauer_s: 30 })[2].s, null)
  assert.equal(T.dauer({ saetze: 2, dauer_s: 30 }).offen, true)
  assert.throws(() => T.starten({ saetze: 1 }, 0), /nicht_faehig/)
  assert.equal(T.timerfaehig({ saetze: 1, dauer_s: 7, intervall: { haenge: 6, entlastung_s: 0 } }), false, 'mehrere Hänge ohne Entlastung')
  assert.equal(T.timerfaehig({ saetze: 1, dauer_s: 7, intervall: { haenge: 1, entlastung_s: 0 } }), true)
  assert.equal(T.timerfaehig({ saetze: 3, wiederholungen: 10, dauer_s: 45 }), false, 'Satzaufgabe mit Wiederholungen')
  assert.equal(T.timerfaehig({ saetze: 1, dauer_s: 1200 }), false, 'Ausdauer in Minuten ist kein Halten')
})

test('Ablauf mit fester Uhr: Zählen im Vorlauf, Startton, Doppelzeichen, Pause, Abschluss; nichts doppelt', () => {
  const soll = { saetze: 2, dauer_s: 7, pause_s: 20, intervall: { haenge: 2, entlastung_s: 3 } }
  const { z, sig } = laufen(T.starten(soll, 0), 0, 200000)
  assert.equal(z.status, 'fertig')
  const V = T.VORLAUF_S * 1000, N = T.VORLAUF_NEU_S * 1000
  assert.deepEqual(sig, [[V - 3000, 'zaehlen'], [V - 2000, 'zaehlen'], [V - 1000, 'zaehlen'], [V, 'halten'], [V + 7000, 'entlasten'], [V + 10000, 'halten'],
    [V + 17000, 'pause'], [V + 37000, 'bereit'], [V + 37000 + N - 3000, 'zaehlen'], [V + 37000 + N - 2000, 'zaehlen'], [V + 37000 + N - 1000, 'zaehlen'],
    [V + 37000 + N, 'halten'], [V + 44000 + N, 'entlasten'], [V + 47000 + N, 'halten'], [V + 54000 + N, 'ende']])
  assert.deepEqual(T.ergebnis(z), [{ satz: 1, seite: null, geplant: 2, gespielt: 2, unterbrochen: 0 }, { satz: 2, seite: null, geplant: 2, gespielt: 2, unterbrochen: 0 }])
})

test('Restzeit aufgerundet; Verlängern nur in Entlasten und Pause', () => {
  let z = T.starten({ saetze: 1, dauer_s: 7, intervall: { haenge: 2, entlastung_s: 3 } }, 0)
  assert.equal(T.rest(z, 0), T.VORLAUF_S); assert.equal(T.rest(z, 9001), 1)
  assert.equal(T.verlaengern(z), z, 'nicht im Vorlauf')
  z = laufen(z, 0, 10500).z
  assert.equal(z.phasen[z.i].art, 'halten'); assert.equal(T.verlaengern(z), z, 'nie beim Halten')
  z = laufen(z, 10600, 17100).z
  assert.equal(z.phasen[z.i].art, 'entlasten')
  z = T.verlaengern(z)
  assert.equal(T.rest(z, 17100), 3 - 0 + T.PLUS_S - 0, 'Entlastung um 15 s länger')
  const r = laufen(z, 17200, 40000)
  assert.equal(r.sig[0][0], 17000 + 3000 + 15000, 'nächster Hang erst nach der verlängerten Entlastung')
})

test('Unterbrechung durch Zeitlücke: kein Nachspielen, Hang unterbrochen, Fortsetzen mit neuem Vorlauf vor dem nächsten Hang', () => {
  const soll = { saetze: 1, dauer_s: 7, intervall: { haenge: 3, entlastung_s: 3 } }
  let { z } = laufen(T.starten(soll, 0), 0, 12000) // mitten im ersten Hang (10–17 s)
  assert.equal(z.phasen[z.i].art, 'halten')
  // Bildschirm 60 s gesperrt: der nächste Takt kommt erst nach der Lücke
  let r = T.takt(z, 72000)
  assert.equal(r.z.status, 'unterbrochen'); assert.equal(r.z.grund, 'luecke'); assert.deepEqual(r.signale, [], 'keine Serie verpasster Signale')
  assert.deepEqual(r.z.unterbrochen, [0]); assert.deepEqual(r.z.gespielt, [])
  assert.deepEqual(T.takt(r.z, 72100).signale, [], 'angehalten bleibt still')
  z = T.fortsetzen(r.z, 80000).z
  assert.equal(z.status, 'laeuft')
  assert.deepEqual(z.phasen.slice(z.i, z.i + 3).map(p => [p.art, p.s]), [['entlasten', 3], ['vorlauf', T.VORLAUF_NEU_S], ['halten', 7]], 'Entlastung bleibt, dann neuer Vorlauf')
  assert.equal(z.phasen[z.i + 2].hang, 2, 'der unterbrochene Hang wird nicht nachgeholt')
  const rest = laufen(z, 80000, 200000)
  assert.equal(rest.z.status, 'fertig')
  assert.deepEqual(T.ergebnis(rest.z), [{ satz: 1, seite: null, geplant: 3, gespielt: 2, unterbrochen: 1 }])
  assert.equal(rest.z.phasen.filter(p => p.art === 'halten').length, 3, 'kein Hang doppelt')
})

test('Unterbrechung: Hintergrund und Tonausfall; in der Entlastung bleibt kein Hang offen; Fortsetzen am Ende ist fertig', () => {
  const soll = { saetze: 1, dauer_s: 5, intervall: { haenge: 2, entlastung_s: 10 } }
  let { z } = laufen(T.starten(soll, 0), 0, 17000) // Entlastung (15–25 s)
  assert.equal(z.phasen[z.i].art, 'entlasten')
  const h = T.takt(z, 17100, { sichtbar: false }).z
  assert.equal(h.status, 'unterbrochen'); assert.equal(h.grund, 'hintergrund'); assert.deepEqual(h.unterbrochen, [])
  assert.equal(T.takt(z, 17100, { ton: false }).z.grund, 'ton')
  // im letzten Hang unterbrochen: Fortsetzen hat keinen Hang mehr und endet ohne Last
  const fh = T.fortsetzen(h, 20000).z
  assert.deepEqual(fh.phasen.slice(fh.i, fh.i + 2).map(p => [p.art, p.s]), [['entlasten', 5], ['vorlauf', T.VORLAUF_NEU_S]], 'Entlastung mit Restzeit (Unterbrechung zählt als Ruhe)')
  let w = laufen(fh, 20000, 31500).z
  assert.equal(w.phasen[w.i].art, 'halten')
  w = T.unterbrechen(w, 'neuladen', 31600)
  const fr = T.fortsetzen(w, 35000)
  const f = fr.z
  assert.equal(f.status, 'fertig'); assert.deepEqual(fr.signale, ['ende'], 'Abschlusszeichen auch nach dem Fortsetzen')
  assert.deepEqual(T.ergebnis(f), [{ satz: 1, seite: null, geplant: 2, gespielt: 1, unterbrochen: 1 }])
})

test('Stopp und Seitenwechsel: Stopp bestätigt nichts, Wechsel wartet auf „Bereit“ und bleibt beim Fortsetzen erhalten', () => {
  const soll = { saetze: 1, dauer_s: 5, intervall: { haenge: 1, entlastung_s: 0 }, seitenweise: true }
  let { z } = laufen(T.starten(soll, 0), 0, 12000) // Hang links 10–15 s
  const g = T.unterbrechen(z, 'stopp', 12000)
  assert.equal(g.status, 'gestoppt'); assert.equal(T.fortsetzen(g, 13000).z, g, 'nach Stopp kein Fortsetzen')
  assert.deepEqual(T.ergebnis(g).map(e => e.gespielt), [0, 0])
  z = laufen(z, 12100, 30000).z
  assert.equal(z.phasen[z.i].art, 'wechsel'); assert.equal(T.rest(z, 30000), null)
  // Unterbrechung im letzten Hang links: der Wechsel bleibt vor dem neuen Vorlauf
  let u = laufen(T.starten(soll, 0), 0, 12000).z
  u = T.fortsetzen(T.unterbrechen(u, 'hintergrund', 12000), 14000).z
  assert.deepEqual(u.phasen.slice(u.i, u.i + 3).map(p => p.art), ['wechsel', 'vorlauf', 'halten'])
  u = T.weiter(u, 15000).z
  assert.equal(u.phasen[u.i].art, 'vorlauf')
  const e = laufen(u, 15000, 40000).z
  assert.deepEqual(T.ergebnis(e).map(x => [x.seite, x.gespielt, x.unterbrochen]), [['links', 0, 1], ['rechts', 1, 0]])
})

test('Uhr springt zurück: gilt als Unterbrechung', () => {
  const z = T.starten({ saetze: 1, dauer_s: 5 }, 100000)
  assert.equal(T.takt(z, 90000).z.status, 'unterbrochen')
})

test('Satzpause 0 s: kein eigener Abschnitt, das Ende des Hangs bekommt das Signal „Pause“', () => {
  const soll = { saetze: 2, dauer_s: 7, pause_s: 0, intervall: { haenge: 2, entlastung_s: 3 } }
  assert.ok(!arten(soll).includes('satzpause'))
  const { sig } = laufen(T.starten(soll, 0), 0, 60000)
  const V = T.VORLAUF_S * 1000
  assert.deepEqual(sig.filter(([t]) => t >= V + 17000 && t <= V + 17000).map(x => x[1]), ['pause'])
})

test('Unterbrechung in der Satzpause und im letzten Hang eines Satzes: die Satzpause bleibt (mit Restzeit)', () => {
  const soll = { saetze: 2, dauer_s: 7, pause_s: 180, intervall: { haenge: 3, entlastung_s: 3 } }
  // im letzten Hang von Satz 1 (30–37 s)
  let z = laufen(T.starten(soll, 0), 0, 33000).z
  z = T.fortsetzen(T.unterbrechen(z, 'hintergrund', 33000), 34000).z
  assert.deepEqual(z.phasen.slice(z.i, z.i + 3).map(p => [p.art, p.s]), [['satzpause', 180], ['vorlauf', 5], ['halten', 7]])
  // 10 s in der Satzpause (37–217 s) unterbrochen, 2 s später fortgesetzt: 168 s Pause bleiben
  let y = laufen(T.starten(soll, 0), 0, 47000).z
  y = T.fortsetzen(T.unterbrechen(y, 'luecke', 47000), 49000).z
  assert.deepEqual(y.phasen.slice(y.i, y.i + 2).map(p => [p.art, p.s]), [['satzpause', 168], ['vorlauf', 5]])
  // nach der vollen Pause im Hintergrund bleibt nur der neue Vorlauf
  let x = laufen(T.starten(soll, 0), 0, 47000).z
  x = T.fortsetzen(T.unterbrechen(x, 'hintergrund', 47000), 400000).z
  assert.deepEqual(x.phasen.slice(x.i, x.i + 2).map(p => p.art), ['vorlauf', 'halten'])
})

test('Seitenweise: Wechsel auch nach der Satzpause; ein unterbrochener Wechsel wartet wieder auf „Bereit“', () => {
  const soll = { saetze: 2, dauer_s: 5, pause_s: 30, intervall: { haenge: 1, entlastung_s: 0 }, seitenweise: true }
  assert.deepEqual(arten(soll), ['vorlauf', 'halten', 'wechsel', 'vorlauf', 'halten', 'satzpause', 'wechsel', 'vorlauf', 'halten', 'wechsel', 'vorlauf', 'halten', 'ende'])
  let z = laufen(T.starten(soll, 0), 0, 16000).z
  assert.equal(z.phasen[z.i].art, 'wechsel')
  z = T.fortsetzen(T.unterbrechen(z, 'hintergrund', 16000), 20000).z
  assert.equal(z.phasen[z.i].art, 'wechsel'); assert.equal(T.rest(z, 20000), null)
})

test('Langsame Takte unter der Lückengrenze: kein Entlastungssignal verschluckt, verspätete Ruhe beginnt mit der Ansage', () => {
  const soll = { saetze: 1, dauer_s: 7, intervall: { haenge: 3, entlastung_s: 2 } }
  const sig = []
  let z = T.starten(soll, 0)
  for (let t = 0; t <= 60000 && z.status === 'laeuft'; t += 1400) { const r = T.takt(z, t); z = r.z; for (const s of r.signale) sig.push([t, s]) }
  assert.equal(z.status, 'fertig')
  assert.deepEqual(sig.map(x => x[1]).filter(s => s !== 'zaehlen'), ['halten', 'entlasten', 'halten', 'entlasten', 'halten', 'ende'])
  for (const [i, [t, s]] of sig.entries()) if (s === 'entlasten') assert.ok(sig.find(([u, x], j) => j > i && x === 'halten')[0] - t >= 2000, 'volle Entlastung ab der Ansage')
})

test('Uhr springt knapp zurück: nicht doppelt gezählt; Stopp aus „unterbrochen“', () => {
  let z = T.starten({ saetze: 1, dauer_s: 5 }, 0)
  const zaehlen = []
  for (const t of [0, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 7500, 8200, 9000, 9500]) { const r = T.takt(z, t); z = r.z; zaehlen.push(...r.signale) }
  assert.deepEqual(zaehlen, ['zaehlen', 'zaehlen', 'zaehlen'])
  const u = T.unterbrechen(z, 'hintergrund', 9600)
  assert.equal(u.status, 'unterbrochen')
  assert.equal(T.unterbrechen(u, 'stopp', 9700).status, 'gestoppt')
})

test('Uhr springt in der Satzpause zurück: die Restzeit bleibt höchstens so lang wie die Pause', () => {
  let t = 1_000_000_000_000
  let z = T.starten({ saetze: 2, dauer_s: 7, pause_s: 120, intervall: { haenge: 2, entlastung_s: 3 } }, t)
  while (z.phasen[z.i].art !== 'satzpause') { t += 200; z = T.takt(z, t).z }
  for (let i = 0; i < 50; i++) { t += 200; z = T.takt(z, t).z }
  t -= 3600_000
  z = T.fortsetzen(T.takt(z, t).z, t + 1000).z
  assert.equal(z.phasen[z.i].art, 'satzpause'); assert.ok(z.phasen[z.i].s <= 120, 'Rest ' + z.phasen[z.i].s + ' s')
})
