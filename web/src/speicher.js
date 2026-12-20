// Daten auf dem Gerät (IndexedDB, eigener schmaler Wrapper ohne Paket). Je Benutzer eine eigene Datenbank, damit sich
// zwei Personen am selben Gerät nicht sehen. Jede Änderung wird sofort gespeichert und in den Ausgangskorb gelegt;
// abgleich.js schickt den Korb, sobald Netz da ist.
//   zeilen: {tabelle, id, daten, version (zuletzt vom Server bestätigt, 0 = neu), geaendert_geraet, geloescht, rev (zählt jede
//            lokale Änderung; daran erkennt der Abgleich, ob die Zeile seit dem Senden erneut geändert wurde), abgelehnt?}
//   korb:   {tabelle, id, zeit}  (je Zeile höchstens ein Eintrag; geschickt wird immer der neueste Stand der Zeile)
//   meta:   {k, w}               (Stand des Abgleichs, Offline-Index, Begriffe …)

const VERSION = 1
let db = null
let dbName = null
let dbBenutzer = null
/** Benutzer, dem die geöffnete Datenbank gehört (der Abgleich schickt ihn mit). */
export const offenFuer = () => (db ? dbBenutzer : null)
export const ereignisse = new EventTarget()

const p = (anfrage) => new Promise((ok, f) => { anfrage.onsuccess = () => ok(anfrage.result); anfrage.onerror = () => f(anfrage.error) })

/** UUIDv7: 48 Bit Millisekunden, dann Zufall (RFC 9562). Sortiert nach Zeit wie die IDs des Servers. */
export function uuid7() {
  const b = crypto.getRandomValues(new Uint8Array(16))
  const ms = Date.now()
  for (let i = 0; i < 6; i++) b[i] = Math.floor(ms / 2 ** (8 * (5 - i))) & 0xff
  b[6] = (b[6] & 0x0f) | 0x70
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

export async function oeffnen(benutzerId) {
  const name = 'kellersthenic-' + benutzerId
  if (db && dbName === name) return db
  if (db) db.close()
  const anfrage = indexedDB.open(name, VERSION)
  anfrage.onupgradeneeded = () => {
    const d = anfrage.result
    const z = d.createObjectStore('zeilen', { keyPath: ['tabelle', 'id'] })
    z.createIndex('tabelle', 'tabelle')
    d.createObjectStore('korb', { keyPath: ['tabelle', 'id'] })
    d.createObjectStore('meta', { keyPath: 'k' })
  }
  db = await p(anfrage)
  dbName = name
  dbBenutzer = benutzerId
  // Eine neuere Fassung der App in einem anderen Tab will die Datenbank ändern: diese Verbindung freigeben.
  db.onversionchange = () => { db.close(); db = null; dbBenutzer = null }
  return db
}

/** Löscht die Daten des Benutzers auf diesem Gerät (Abmelden). */
export function schliessen() { if (db) { db.close(); db = null; dbName = null; dbBenutzer = null } }

export async function entfernen(benutzerId) {
  schliessen()
  await p(indexedDB.deleteDatabase('kellersthenic-' + benutzerId)).catch(() => {})
}

function bereit() { if (!db) throw new Error('Speicher nicht geöffnet'); return db }

/** Führt fn mit den Stores in einer Transaktion aus; das Ergebnis kommt nach dem Abschluss. */
export function tx(stores, modus, fn) {
  return new Promise((ok, f) => {
    const t = bereit().transaction(stores, modus)
    let ergebnis
    t.oncomplete = () => ok(ergebnis)
    t.onerror = () => f(t.error)
    t.onabort = () => f(t.error || new Error('abgebrochen'))
    Promise.resolve(fn(Object.fromEntries(stores.map(s => [s, t.objectStore(s)])))).then(e => { ergebnis = e }, e => { try { t.abort() } catch {} f(e) })
  })
}

export const holen = (tabelle, id) => tx(['zeilen'], 'readonly', s => p(s.zeilen.get([tabelle, id])))
export async function alle(tabelle, { mitGeloeschten = false } = {}) {
  const z = await tx(['zeilen'], 'readonly', s => p(s.zeilen.index('tabelle').getAll(tabelle)))
  return mitGeloeschten ? z : z.filter(x => !x.geloescht)
}
export const metaLesen = async (k) => (await tx(['meta'], 'readonly', s => p(s.meta.get(k))))?.w
export const metaSchreiben = (k, w) => tx(['meta'], 'readwrite', s => p(s.meta.put({ k, w })))
export const korb = () => tx(['korb'], 'readonly', s => p(s.korb.getAll()))

const KINDER = { einheit: [['einheit_uebung', 'einheit_id']], einheit_uebung: [['satz', 'einheit_uebung_id'], ['rueckmeldung', null]] }

/**
 * Speichert eine Zeile (neu oder geändert) und legt sie in den Ausgangskorb. loeschen: Grabstein samt Kindern.
 * Ergebnis: die gespeicherte Zeile.
 */
export async function speichern(tabelle, id, daten, { loeschen = false } = {}) {
  const zeit = new Date().toISOString()
  const zeile = await tx(['zeilen', 'korb'], 'readwrite', async (s) => {
    const markieren = async (tab, zid, neu, weg) => {
      const alt = await p(s.zeilen.get([tab, zid]))
      if (!alt && weg) return null
      const z = { tabelle: tab, id: zid, daten: neu ?? alt?.daten, version: alt?.version ?? 0, geaendert_geraet: zeit, geloescht: weg, rev: (alt?.rev || 0) + 1 }
      await p(s.zeilen.put(z))
      await p(s.korb.put({ tabelle: tab, id: zid, zeit }))
      if (weg) {
        for (const [kind, spalte] of KINDER[tab] || []) {
          const liste = spalte ? (await p(s.zeilen.index('tabelle').getAll(kind))).filter(k => k.daten?.[spalte] === zid && !k.geloescht) : [{ id: zid }]
          for (const k of liste) await markieren(kind, k.id, null, true)
        }
      }
      return z
    }
    return markieren(tabelle, id, daten, loeschen)
  })
  ereignisse.dispatchEvent(new CustomEvent('geaendert', { detail: { tabelle, id, lokal: true } }))
  return zeile
}

/** Für abgleich.js: Ergebnisse und Änderungen des Servers übernehmen (in einer Transaktion). */
/**
 * Der Server hat alte gelöschte Einträge entfernt und unser Stand ist älter (Antwort „voll“): alle Zeilen ohne offene
 * Änderung im Korb verwerfen und ab Stand 0 neu laden. Was im Korb liegt, bleibt und geht beim nächsten Abgleich hinaus.
 */
export async function neuAufbauen(bereinigt) {
  await tx(['zeilen', 'korb', 'meta'], 'readwrite', async (s) => {
    const offen = new Set((await p(s.korb.getAllKeys())).map(k => JSON.stringify(k)))
    for (const k of await p(s.zeilen.getAllKeys())) if (!offen.has(JSON.stringify(k))) await p(s.zeilen.delete(k))
    await p(s.meta.put({ k: 'stand', w: 0 }))
    await p(s.meta.put({ k: 'bereinigt', w: bereinigt || 0 }))
  })
  ereignisse.dispatchEvent(new CustomEvent('geaendert', { detail: { lokal: false } }))
}

export async function serverUebernehmen({ gesendet, revs, ergebnisse, aenderungen, stand }) {
  const abgelehnt = []
  await tx(['zeilen', 'korb', 'meta'], 'readwrite', async (s) => {
    for (let i = 0; i < ergebnisse.length; i++) {
      const r = ergebnisse[i], g = gesendet[i]
      const lokal = await p(s.zeilen.get([g.tabelle, g.id]))
      const unveraendert = lokal && (lokal.rev || 0) === revs[i]
      if (r.status === 'abgelehnt') {
        abgelehnt.push({ tabelle: g.tabelle, id: g.id, fehler: r.fehler })
        // Mit aktueller Fassung des Servers (eigene Übung inzwischen geprüft): diese übernehmen, auch wenn die Zeile seither
        // erneut geändert wurde; sonst bliebe das Gerät bei einem alten Stand hängen. Die gesendete Fassung hält der Server als Konflikt.
        if (r.zeile) { await p(s.korb.delete([g.tabelle, g.id])); await zeileAblegen(s, r.zeile); const z = await p(s.zeilen.get([g.tabelle, g.id])); if (z) await p(s.zeilen.put({ ...z, abgelehnt: r.fehler })); continue }
        if (unveraendert) { await p(s.korb.delete([g.tabelle, g.id])); await p(s.zeilen.put({ ...lokal, abgelehnt: r.fehler })) }
        continue
      }
      if (!unveraendert) {
        // Inzwischen erneut geändert: Korb bleibt, aber die neue Fassung baut auf der Version des Servers auf.
        if (lokal && r.zeile) await p(s.zeilen.put({ ...lokal, version: r.zeile.version }))
        continue
      }
      await p(s.korb.delete([g.tabelle, g.id]))
      if (!r.zeile) { await p(s.zeilen.delete([g.tabelle, g.id])); continue }
      if (r.zeile.id !== g.id) await p(s.zeilen.delete([g.tabelle, g.id]))
      await zeileAblegen(s, r.zeile)
    }
    for (const z of aenderungen) {
      // Eigene, noch nicht übertragene Änderungen haben Vorrang; der Server entscheidet beim nächsten Senden.
      if (await p(s.korb.get([z.tabelle, z.id]))) continue
      await zeileAblegen(s, z)
    }
    await p(s.meta.put({ k: 'stand', w: stand }))
    if (abgelehnt.length) {
      const alt = (await p(s.meta.get('abgelehnt')))?.w || []
      await p(s.meta.put({ k: 'abgelehnt', w: [...alt, ...abgelehnt].slice(-50) }))
    }
  })
  ereignisse.dispatchEvent(new CustomEvent('geaendert', { detail: { lokal: false } }))
  return abgelehnt
}

async function zeileAblegen(s, z) {
  if (z.geloescht) return p(s.zeilen.delete([z.tabelle, z.id]))
  const alt = await p(s.zeilen.get([z.tabelle, z.id]))
  return p(s.zeilen.put({ tabelle: z.tabelle, id: z.id, daten: z.daten, version: z.version, geaendert_geraet: z.geaendert_geraet, geloescht: false, rev: alt?.rev || 0 }))
}

/** Eine Zeile, die der Server gerade angelegt hat (z. B. eine Entscheidung des Coachs), sofort auf dem Gerät ablegen. */
export async function ablegen(z) {
  await tx(['zeilen', 'korb'], 'readwrite', async (s) => { if (!(await p(s.korb.get([z.tabelle, z.id])))) await zeileAblegen(s, z) })
  ereignisse.dispatchEvent(new CustomEvent('geaendert', { detail: { tabelle: z.tabelle, id: z.id, lokal: false } }))
}
