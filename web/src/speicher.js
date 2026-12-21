// Daten auf dem Gerät (IndexedDB, eigener schmaler Wrapper ohne Paket). Je Benutzer eine eigene Datenbank, damit sich
// zwei Personen am selben Gerät nicht sehen. Jede Änderung wird sofort gespeichert und in den Ausgangskorb gelegt;
// abgleich.js schickt den Korb, sobald Netz da ist.
//   zeilen: {tabelle, id, daten, version (Version des Servers, auf der der Inhalt aufbaut; 0 = neu), geaendert_geraet, geloescht,
//            rev (zählt jede lokale Änderung; daran erkennt der Abgleich, ob die Zeile seit dem Senden erneut geändert wurde),
//            fremd (zählt, wie oft der Abgleich den Inhalt durch eine Fassung von anderswo ersetzt hat; daran erkennt ein offenes
//            Formular, dass es auf einem alten Stand aufbaut), abgelehnt?}
//   korb:   {tabelle, id, zeit}  (je Zeile höchstens ein Eintrag; geschickt wird immer der neueste Stand der Zeile)
//   meta:   {k, w}               (Stand des Abgleichs, Offline-Index, Begriffe …)

const VERSION = 1
let db = null
let dbName = null
let dbBenutzer = null
/** Benutzer, dem die geöffnete Datenbank gehört (der Abgleich schickt ihn mit). */
export const offenFuer = () => (db ? dbBenutzer : null)
/** 'geaendert': Zeilen oder Korb haben sich geändert (lokal: true bei eigener Änderung); 'fehler': Schreiben auf dem Gerät
 * gescheitert (Speicher voll oder nicht verfügbar), detail ist der Fehler. */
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
 * Version, auf der eine neue Fassung aufbaut. Ein Formular gibt den Stand beim Öffnen mit (basis: {version, fremd}; fremd null:
 * die Zeile gab es da noch nicht). Hat der Abgleich die Zeile seither durch eine fremde Fassung ersetzt, baut der Inhalt auf der
 * alten Version auf: Die geht mit, und der Server legt die andere Fassung als Konflikt ab, statt sie still zu überschreiben.
 */
const aufbauend = (alt, basis) => (basis && alt && (basis.fremd === null || (alt.fremd || 0) !== basis.fremd) ? basis.version : alt?.version ?? 0)

/** Schreibt in einer Transaktion: inhalt(alt) liefert die neuen Daten (undefined: nichts tun). Fehler meldet 'fehler'. */
async function schreiben(tabelle, id, inhalt, { loeschen = false, basis } = {}) {
  const zeit = new Date().toISOString()
  let zeile
  try {
    zeile = await tx(['zeilen', 'korb'], 'readwrite', async (s) => {
      const markieren = async (tab, zid, neu, weg, b) => {
        const alt = await p(s.zeilen.get([tab, zid]))
        if (!alt && weg) return null
        const z = { tabelle: tab, id: zid, daten: neu ?? alt?.daten, version: aufbauend(alt, b), geaendert_geraet: zeit, geloescht: weg, rev: (alt?.rev || 0) + 1, fremd: alt?.fremd || 0 }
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
      const daten = inhalt(await p(s.zeilen.get([tabelle, id])))
      return daten === undefined ? null : markieren(tabelle, id, daten, loeschen, basis)
    })
  } catch (e) {
    ereignisse.dispatchEvent(new CustomEvent('fehler', { detail: e }))
    throw e
  }
  if (zeile) ereignisse.dispatchEvent(new CustomEvent('geaendert', { detail: { tabelle, id, lokal: true } }))
  return zeile
}

/**
 * Speichert eine Zeile (neu oder geändert) und legt sie in den Ausgangskorb. loeschen: Grabstein samt Kindern.
 * basis: Stand, auf dem ein Formular aufbaut ({version, fremd} der Zeile beim Öffnen; siehe aufbauend). Ergebnis: die gespeicherte Zeile.
 */
export const speichern = (tabelle, id, daten, optionen) => schreiben(tabelle, id, () => daten, optionen)

/**
 * Ändert einzelne Felder auf dem Stand, der gerade auf dem Gerät liegt (Lesen und Schreiben in einer Transaktion). So
 * überschreibt ein zweiter Aufruf mit dem alten Stand der Seite (Notiz, dann gleich „Beenden“) den ersten nicht.
 * Fehlt die Zeile oder ist sie gelöscht, passiert nichts (Ergebnis null).
 */
export const aendern = (tabelle, id, felder) => schreiben(tabelle, id, alt => (alt && !alt.geloescht ? { ...alt.daten, ...felder } : undefined))

/** Schlüssel der Zeilen, die es nur auf dem Gerät gibt: im Ausgangskorb oder vom Server abgelehnt (nicht übertragen). */
async function offeneSchluessel(s) {
  const k = new Set((await p(s.korb.getAllKeys())).map(x => JSON.stringify(x)))
  for (const z of await p(s.zeilen.getAll())) if (z.abgelehnt) k.add(JSON.stringify([z.tabelle, z.id]))
  return k
}

/** Anzahl der Änderungen, die nur auf dem Gerät liegen (Korb und abgelehnte Zeilen); beim Abmelden gingen sie verloren. */
export const unuebertragen = () => tx(['zeilen', 'korb'], 'readonly', async (s) => (await offeneSchluessel(s)).size)

/**
 * Sitzung beendet (401), aber Änderungen liegen nur auf dem Gerät: nur diese behalten (Korb, abgelehnte Zeilen), alle übrigen
 * Zeilen und den Offline-Stand löschen; nach der nächsten Anmeldung lädt der Abgleich ab Stand 0 neu.
 * Ergebnis: true, wenn nichts zu behalten war (dann kann die Datenbank ganz weg).
 */
export async function nurOffeneBehalten() {
  return tx(['zeilen', 'korb', 'meta'], 'readwrite', async (s) => {
    const behalten = await offeneSchluessel(s)
    for (const k of await p(s.zeilen.getAllKeys())) if (!behalten.has(JSON.stringify(k))) await p(s.zeilen.delete(k))
    await p(s.meta.clear())
    return behalten.size === 0
  })
}

/** Für abgleich.js: Ergebnisse und Änderungen des Servers übernehmen (in einer Transaktion). */
/**
 * Der Server hat alte gelöschte Einträge entfernt und unser Stand ist älter (Antwort „voll“): alle Zeilen ohne offene
 * Änderung verwerfen und ab Stand 0 neu laden. Was im Korb liegt, bleibt und geht beim nächsten Abgleich hinaus; abgelehnte
 * Zeilen gibt es nur hier, sie bleiben ebenfalls.
 */
export async function neuAufbauen(bereinigt) {
  await tx(['zeilen', 'korb', 'meta'], 'readwrite', async (s) => {
    const offen = await offeneSchluessel(s)
    for (const k of await p(s.zeilen.getAllKeys())) if (!offen.has(JSON.stringify(k))) await p(s.zeilen.delete(k))
    await p(s.meta.put({ k: 'stand', w: 0 }))
    await p(s.meta.put({ k: 'bereinigt', w: bereinigt || 0 }))
  })
  ereignisse.dispatchEvent(new CustomEvent('geaendert', { detail: { lokal: false } }))
}

/**
 * seit: Stand, mit dem gefragt wurde. Hat inzwischen ein anderer Tab den Stand weitergeschrieben, ist diese Antwort älter:
 * dann nur die Ergebnisse der gesendeten Zeilen übernehmen, nicht die Änderungen und den Stand. 'geaendert' kommt nur, wenn
 * sich Zeilen oder Korb wirklich geändert haben (sonst zeichnet jeder Abgleich die Seiten neu).
 */
export async function serverUebernehmen({ seit, gesendet, revs, ergebnisse, aenderungen, stand }) {
  const abgelehnt = []
  let geaendert = false
  await tx(['zeilen', 'korb', 'meta'], 'readwrite', async (s) => {
    const ablegen = async (z, optionen) => { if (await zeileAblegen(s, z, optionen)) geaendert = true }
    const ausKorb = async (k) => { if (await p(s.korb.get(k))) { await p(s.korb.delete(k)); geaendert = true } }
    for (let i = 0; i < ergebnisse.length; i++) {
      const r = ergebnisse[i], g = gesendet[i]
      const k = [g.tabelle, g.id]
      const lokal = await p(s.zeilen.get(k))
      const unveraendert = lokal && (lokal.rev || 0) === revs[i]
      if (r.status === 'abgelehnt') {
        abgelehnt.push({ tabelle: g.tabelle, id: g.id, fehler: r.fehler })
        // Mit aktueller Fassung des Servers (eigene Übung inzwischen geprüft): diese übernehmen, auch wenn die Zeile seither
        // erneut geändert wurde; sonst bliebe das Gerät bei einem alten Stand hängen. Die gesendete Fassung hält der Server als Konflikt.
        if (r.zeile) { await ausKorb(k); await ablegen(r.zeile, { immer: true }); const z = await p(s.zeilen.get(k)); if (z) await p(s.zeilen.put({ ...z, abgelehnt: r.fehler })); geaendert = true; continue }
        if (unveraendert) { await ausKorb(k); await p(s.zeilen.put({ ...lokal, abgelehnt: r.fehler })); geaendert = true }
        continue
      }
      // Hat sich die gesendete Fassung durchgesetzt (übernommen, oder im Konflikt mit der späteren Gerätezeit gewonnen)?
      // Der Server nennt den Gewinner (L11); bei gleicher Millisekunde gewinnt er, obwohl die Gerätezeiten gleich sind.
      // Ohne Angabe (älterer Server) wie bisher an der Gerätezeit erkennen.
      const eigen = r.status === 'ok' || (r.gewinner ? r.gewinner === 'geraet' : !!r.zeile && r.zeile.geaendert_geraet === g.geaendert_geraet)
      if (!unveraendert) {
        // Inzwischen erneut geändert: Korb bleibt. Hat sich die gesendete Fassung durchgesetzt, baut die neue auf deren Version
        // auf. Hat der Server gewonnen, baut sie auf der unterlegenen Fassung auf: alte Version behalten, damit der Server beim
        // nächsten Senden wieder einen Konflikt erkennt, statt seine Fassung still zu überschreiben.
        if (lokal && r.zeile && eigen && r.zeile.version > (lokal.version || 0)) await p(s.zeilen.put({ ...lokal, version: r.zeile.version }))
        continue
      }
      await ausKorb(k)
      if (!r.zeile) { if (lokal) { await p(s.zeilen.delete(k)); geaendert = true } continue }
      if (r.zeile.id !== g.id) { await p(s.zeilen.delete(k)); geaendert = true }
      await ablegen(r.zeile, { eigen })
    }
    if ((((await p(s.meta.get('stand')))?.w) || 0) === seit) {
      for (const z of aenderungen) {
        // Eigene, noch nicht übertragene Änderungen haben Vorrang; der Server entscheidet beim nächsten Senden.
        if (await p(s.korb.get([z.tabelle, z.id]))) continue
        await ablegen(z)
      }
      await p(s.meta.put({ k: 'stand', w: stand }))
    }
    if (abgelehnt.length) {
      const alt = (await p(s.meta.get('abgelehnt')))?.w || []
      await p(s.meta.put({ k: 'abgelehnt', w: [...alt, ...abgelehnt].slice(-50) }))
      geaendert = true
    }
  })
  if (geaendert) ereignisse.dispatchEvent(new CustomEvent('geaendert', { detail: { lokal: false } }))
  return abgelehnt
}

/**
 * Fassung des Servers ablegen. eigen: Bestätigung einer Fassung dieses Geräts; sonst ersetzt sie den Inhalt (fremd zählt mit).
 * Dieselbe Version ist derselbe Stand und wird übersprungen (immer: trotzdem ersetzen). Ergebnis: true, wenn sich etwas geändert hat.
 */
async function zeileAblegen(s, z, { eigen = false, immer = false } = {}) {
  const alt = await p(s.zeilen.get([z.tabelle, z.id]))
  if (z.geloescht) { if (!alt) return false; await p(s.zeilen.delete([z.tabelle, z.id])); return true }
  if (alt && !alt.geloescht && alt.version === z.version && !immer) return false
  await p(s.zeilen.put({ tabelle: z.tabelle, id: z.id, daten: z.daten, version: z.version, geaendert_geraet: z.geaendert_geraet, geloescht: false,
    rev: alt?.rev || 0, fremd: (alt?.fremd || 0) + (alt && !eigen ? 1 : 0) }))
  return true
}

/** Eine Zeile, die der Server gerade angelegt hat (z. B. eine Entscheidung des Coachs), sofort auf dem Gerät ablegen. */
export async function ablegen(z) {
  const neu = await tx(['zeilen', 'korb'], 'readwrite', async (s) => !(await p(s.korb.get([z.tabelle, z.id]))) && zeileAblegen(s, z))
  if (neu) ereignisse.dispatchEvent(new CustomEvent('geaendert', { detail: { tabelle: z.tabelle, id: z.id, lokal: false } }))
}
