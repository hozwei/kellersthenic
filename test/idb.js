// Kleiner Nachbau von IndexedDB für Tests der App in Node (web/src/speicher.js), nur was der Wrapper benutzt. Änderungen einer
// Transaktion gelten erst beim Abschluss. stoere: Jede Transaktion scheitert beim Abschluss; verliere(): Der Browser schließt alle
// Verbindungen (iOS im Hintergrund), ereignis: false ohne „close“.
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { transformSync } from 'esbuild'

export function idbNachbau() {
  const lager = new Map(), offen = new Set(), laufende = new Set()
  const key = (pfad, w) => JSON.stringify(Array.isArray(pfad) ? pfad.map(x => w[x]) : w[pfad])
  class Verbindung {
    constructor(name) { this.name = name; this.zu = false; offen.add(this) }
    close() { this.zu = true; offen.delete(this) }
    createObjectStore(n, { keyPath }) { lager.get(this.name).set(n, { pfad: keyPath, zeilen: new Map() }); return { createIndex() {} } }
    transaction(namen, modus) {
      if (this.zu) throw Object.assign(new Error('Verbindung geschlossen'), { name: 'InvalidStateError' })
      const l = lager.get(this.name), t = { zaehlt: 0, fertig: false, schreibt: modus === 'readwrite' }
      let kopie = null, wartend = []
      const ende = (ereignis, e) => { if (t.fertig) return; t.fertig = true; t.error = e; laufende.delete(t); t[ereignis]?.(); for (const x of [...laufende]) x.beginnen() }
      t.abort = (e) => ende('onabort', e)
      const mit = (tun) => {
        if (t.fertig) throw new Error('TransactionInactiveError')
        t.zaehlt++
        const r = {}
        const los = () => { queueMicrotask(() => { try { r.result = tun(); r.onsuccess?.() } catch (e) { r.error = e; r.onerror?.(); t.abort(e) } }); setImmediate(() => { t.zaehlt--; pruefen() }) }
        if (kopie) los(); else wartend.push(los)
        return r
      }
      const pruefen = () => setImmediate(() => {
        if (t.fertig || t.zaehlt || !kopie) return
        if (idb.stoere) return ende('onabort')
        if (t.schreibt) for (const [n, m] of kopie) l.get(n).zeilen = m
        ende('oncomplete')
      })
      // Wie im Browser: Eine Transaktion beginnt erst, wenn keine frühere mehr läuft, die dieselben Speicher schreibt (oder die sie schreiben will).
      t.beginnen = () => {
        if (kopie) return
        for (const x of laufende) { if (x === t) break; if (x.l === l && (x.schreibt || t.schreibt) && x.namen.some(n => namen.includes(n))) return }
        kopie = new Map(namen.map(n => [n, new Map(l.get(n).zeilen)]))
        for (const los of wartend) los()
        wartend = []; pruefen()
      }
      Object.assign(t, { l, namen })
      t.objectStore = (n) => {
        const pfad = l.get(n).pfad, alle = () => [...kopie.get(n).values()].map(x => structuredClone(x))
        return { get: (k) => mit(() => structuredClone(kopie.get(n).get(JSON.stringify(k)))), put: (w) => mit(() => { kopie.get(n).set(key(pfad, w), structuredClone(w)) }), delete: (k) => mit(() => { kopie.get(n).delete(JSON.stringify(k)) }),
          clear: () => mit(() => { kopie.get(n).clear() }), getAll: () => mit(alle), getAllKeys: () => mit(() => [...kopie.get(n).keys()].map(x => JSON.parse(x))), index: (i) => ({ getAll: (w) => mit(() => alle().filter(x => x[i] === w)) }) }
      }
      laufende.add(t); t.beginnen()
      return t
    }
  }
  const idb = {
    lager, stoere: false,
    open: (name) => { const r = {}; queueMicrotask(() => { const neu = !lager.has(name); if (neu) lager.set(name, new Map()); r.result = new Verbindung(name); if (neu) r.onupgradeneeded?.(); r.onsuccess?.() }); return r },
    deleteDatabase: (name) => { const r = {}; queueMicrotask(() => { for (const v of [...offen]) if (v.name === name) v.onversionchange?.(); lager.delete(name); r.onsuccess?.() }); return r },
    verliere: ({ ereignis = true } = {}) => { for (const v of [...offen]) { v.close(); if (ereignis) v.onclose?.() } }
  }
  return idb
}

/** „ks:sprachen“ erzeugt sonst web/bau.mjs beim Bündeln; hier leer (Texte sind dann ihre Schlüssel). */
export const ohneSprachen = () => registerHooks({
  resolve: (n, k, weiter) => (n === 'ks:sprachen' ? { url: 'ks:sprachen', shortCircuit: true } : weiter(n, k)),
  load: (u, k, weiter) => (u === 'ks:sprachen' ? { format: 'module', source: 'export default { de: {} }', shortCircuit: true } : weiter(u, k))
})
/** Module der App mit JSX in Node laden (wie web/bau.mjs übersetzt), für ihre Funktionen ohne Oberfläche. */
export const mitJsx = () => registerHooks({
  load: (u, k, weiter) => (u.endsWith('.jsx') ? { format: 'module', shortCircuit: true, source: transformSync(readFileSync(fileURLToPath(u), 'utf8'), { loader: 'jsx', jsx: 'automatic', jsxImportSource: 'preact' }).code } : weiter(u, k))
})
