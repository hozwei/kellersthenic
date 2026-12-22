// Daten auf dem Gerät öffnen (web/src/speicher.js), wenn mehreres zugleich geschieht: Die App startet mit dem bekannten Konto, und
// die Antwort des Servers sagt „Sitzung beendet“ oder nennt ein anderes Konto, bevor IndexedDB fertig ist.
import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'

/** Nachgebildetes IndexedDB: Öffnen antwortet erst mit fertig(name), Löschen wartet wie im Browser auf offene Verbindungen. */
let wartend, verbindungen
globalThis.indexedDB = {
  open: (name) => { const r = { name }; wartend.push(r); return r },
  deleteDatabase: (name) => {
    const r = {}
    setTimeout(() => {
      for (const v of verbindungen) if (v.name === name && !v.zu) v.onversionchange?.()
      if (verbindungen.every(v => v.name !== name || v.zu)) r.onsuccess()
    })
    return r
  }
}
const fertig = async (name) => {
  const r = wartend.splice(wartend.findIndex(x => x.name === name), 1)[0]
  const v = { name, zu: false, close() { v.zu = true } }
  verbindungen.push(v); r.result = v; r.onsuccess()
  await new Promise(ok => setTimeout(ok))
  return v
}
const { entfernen, oeffnen, offenFuer, schliessen } = await import('../web/src/speicher.js')
beforeEach(() => { schliessen(); wartend = []; verbindungen = [] })
const A = 'kellersthenic-a', B = 'kellersthenic-b'

test('Zwei gleichzeitige Aufrufe teilen sich eine Verbindung; das Löschen beim Abmelden kommt durch', async () => {
  const eins = oeffnen('a'), zwei = oeffnen('a')
  assert.equal(wartend.length, 1)
  const v = await fertig(A)
  assert.equal(await eins, v); assert.equal(await zwei, v)
  assert.equal(offenFuer(), 'a')
  await entfernen('a') // hinge mit einer zweiten, nie geschlossenen Verbindung für immer
  assert.equal(v.zu, true); assert.equal(offenFuer(), null)
})

test('Vor dem Ende geschlossen: keine Verbindung bleibt offen, danach geht es neu auf', async () => {
  const eins = oeffnen('a')
  schliessen()
  const v = await fertig(A)
  assert.equal(await eins, null); assert.equal(v.zu, true); assert.equal(offenFuer(), null)
  const zwei = oeffnen('a')
  assert.equal(await fertig(A), await zwei); assert.equal(offenFuer(), 'a')
})

test('Anderes Konto während des Öffnens: Es gilt immer das zuletzt verlangte, egal, welche Datenbank zuerst antwortet', async () => {
  for (const folge of [[A, B], [B, A]]) {
    const a = oeffnen('a'), b = oeffnen('b')
    for (const n of folge) await fertig(n)
    assert.equal(await a, null); assert.equal((await b).name, B)
    assert.equal(offenFuer(), 'b')
    assert.deepEqual(verbindungen.filter(v => !v.zu).map(v => v.name), [B])
    schliessen(); verbindungen = []
  }
})

test('Eine neuere Fassung in einem anderen Tab schließt nur die eigene Verbindung; ein Fehler beim Öffnen gilt nicht für den nächsten Versuch', async () => {
  const a = oeffnen('a'); const va = await fertig(A); await a
  const b = oeffnen('b'); const vb = await fertig(B); await b
  assert.equal(va.zu, true)
  va.onversionchange()
  assert.equal(vb.zu, false); assert.equal(offenFuer(), 'b')
  vb.onversionchange()
  assert.equal(vb.zu, true); assert.equal(offenFuer(), null)
  const c = oeffnen('a')
  const r = wartend.pop(); r.error = new Error('voll'); r.onerror()
  await assert.rejects(c, /voll/)
  const d = oeffnen('a'); await fertig(A)
  assert.equal((await d).name, A)
})

test('Das vorige Konto wird gelöscht, während das neue schon aufgeht oder offen ist (zwei Fenster prüfen zugleich): Das neue bleibt', async () => {
  for (const schonOffen of [false, true]) {
    const a = oeffnen('a'); const va = await fertig(A); await a
    const b = oeffnen('b'); if (schonOffen) await fertig(B)
    await entfernen('a'); schliessen('a')
    if (!schonOffen) await fertig(B)
    assert.equal((await b)?.name, B, schonOffen ? 'offen' : 'geht gerade auf'); assert.equal(offenFuer(), 'b')
    assert.equal(va.zu, true); assert.deepEqual(verbindungen.filter(v => !v.zu).map(v => v.name), [B])
    schliessen(); verbindungen = []; assert.equal(offenFuer(), null)
  }
})
