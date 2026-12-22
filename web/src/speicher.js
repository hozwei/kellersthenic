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
/** Benutzer, dem die geöffnete Datenbank gehört (der Abgleich schickt ihn mit); auch solange der Browser die Verbindung verloren hat. */
export const offenFuer = () => dbBenutzer
/** 'geaendert': Zeilen oder Korb haben sich geändert (lokal: true bei eigener Änderung; zeilen: die geänderten Zeilen in der
 * Reihenfolge des Schreibens, gelöschte mit geloescht: true; ohne zeilen kann sich alles geändert haben). 'fehler': Schreiben auf
 * dem Gerät gescheitert (Speicher voll oder nicht verfügbar), detail ist der Fehler. 'geschlossen': Ein anderes Fenster löscht die
 * Datenbank (dort abgemeldet) oder ändert ihren Aufbau. */
export const ereignisse = new EventTarget()
/** Steigt, sobald gelesene Zeilen nicht mehr gelten: andere Verbindung (Konto), geschlossen oder geleert. */
let nummer = 0
export const verbindung = () => nummer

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

/** Laufendes Öffnen {name, v}: Weitere Aufrufe für dasselbe Konto warten darauf mit; schliessen() macht es ungültig. */
let laufend = null

/**
 * Verbindung für ein Konto. Gleichzeitige Aufrufe (Start mit dem bekannten Konto, Antwort des Servers) teilen sich eine; eine zweite,
 * die niemand schließt, hielte das Löschen beim Abmelden für immer auf. Ergebnis null: inzwischen geschlossen oder für ein anderes
 * Konto geöffnet.
 */
function verbinden(benutzerId) {
  const name = 'kellersthenic-' + benutzerId
  if (laufend?.name === name) return laufend.v
  const anfrage = indexedDB.open(name, VERSION)
  anfrage.onupgradeneeded = () => {
    const d = anfrage.result
    const z = d.createObjectStore('zeilen', { keyPath: ['tabelle', 'id'] })
    z.createIndex('tabelle', 'tabelle')
    d.createObjectStore('korb', { keyPath: ['tabelle', 'id'] })
    d.createObjectStore('meta', { keyPath: 'k' })
  }
  const dieses = laufend = { name, v: null }
  dieses.v = p(anfrage).then(neu => {
    if (laufend !== dieses) { neu.close(); return null }
    laufend = null
    // Dasselbe Konto wie vorher (Verbindung verloren): Was schon gelesen ist, gilt weiter.
    if (dbName !== name) nummer++
    db = neu; dbName = name; dbBenutzer = benutzerId
    // Der Browser schließt Verbindungen auch von sich aus (iOS im Hintergrund): Der nächste Zugriff öffnet sie wieder (tx).
    neu.onclose = () => { if (db === neu) db = null }
    // Ein anderes Fenster löscht die Datenbank oder eine neuere Fassung der App will sie ändern: diese Verbindung freigeben.
    neu.onversionchange = () => { neu.close(); if (db === neu) { schliessen(); ereignisse.dispatchEvent(new Event('geschlossen')) } }
    return neu
  }, (e) => { if (laufend === dieses) laufend = null; throw e })
  return dieses.v
}

/** Öffnet die Datenbank des Benutzers (Ergebnis null: siehe verbinden). */
export async function oeffnen(benutzerId) {
  if (dbBenutzer === benutzerId) return db || verbinden(benutzerId)
  if (laufend?.name !== 'kellersthenic-' + benutzerId) schliessen()
  return verbinden(benutzerId)
}

/** nur: allein die Datenbank dieses Kontos; ein anderes, das inzwischen offen ist oder gerade aufgeht, bleibt. */
export function schliessen(nur = null) {
  if (nur && ![dbName, laufend?.name].includes('kellersthenic-' + nur)) return
  laufend = null; if (dbName) { db?.close(); db = null; dbName = null; dbBenutzer = null; nummer++ }
}

/** Löscht die Daten des Benutzers auf diesem Gerät (Abmelden). */
export async function entfernen(benutzerId) {
  schliessen(benutzerId)
  await p(indexedDB.deleteDatabase('kellersthenic-' + benutzerId)).catch(() => {})
}

/**
 * Führt fn mit den Stores in einer Transaktion aus; das Ergebnis kommt nach dem Abschluss. Hat der Browser die Verbindung geschlossen
 * (transaction() wirft InvalidStateError), wird sie einmal neu geöffnet, solange dasselbe Konto offen ist.
 */
async function tx(stores, modus, fn) {
  if (!dbName) throw new Error('Speicher nicht geöffnet')
  let t = null
  if (db) try { t = db.transaction(stores, modus) } catch (e) { if (e?.name !== 'InvalidStateError') throw e; db = null }
  if (!t) {
    const neu = await verbinden(dbBenutzer)
    if (!neu) throw new Error('Speicher nicht geöffnet')
    t = neu.transaction(stores, modus)
  }
  return new Promise((ok, f) => {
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
/** Mehrere Tabellen aus einem Stand (eine Transaktion), ohne gelöschte Zeilen: {tabelle: Zeilen}. */
export const tabellenLesen = (tabellen) => tx(['zeilen'], 'readonly', async (s) =>
  Object.fromEntries(await Promise.all(tabellen.map(async (t) => [t, (await p(s.zeilen.index('tabelle').getAll(t))).filter(x => !x.geloescht)]))))
export const metaLesen = async (k) => (await tx(['meta'], 'readonly', s => p(s.meta.get(k))))?.w
export const metaSchreiben = (k, w) => tx(['meta'], 'readwrite', s => p(s.meta.put({ k, w })))
export const korb = () => tx(['korb'], 'readonly', s => p(s.korb.getAll()))

/**
 * Alles zum Senden aus einem Stand (eine Transaktion): der Korb in der Reihenfolge von sortieren, die Zeilen seiner ersten Einträge
 * (mindestens n vorhandene, sonst alle) und die Zähler des Abgleichs.
 */
export const sendestand = (sortieren, n) => tx(['korb', 'zeilen', 'meta'], 'readonly', async (s) => {
  const [korb, seit, bereinigt, weg] = await Promise.all([p(s.korb.getAll()), ...['stand', 'bereinigt', 'unterwegs'].map(k => p(s.meta.get(k)))])
  const unterwegs = weg?.w || null, offen = unterwegs ? [] : korb.sort(sortieren)
  const zeilen = []
  for (let i = 0; i < offen.length && zeilen.filter(Boolean).length < n; i += n) zeilen.push(...await Promise.all(offen.slice(i, i + n).map(k => p(s.zeilen.get([k.tabelle, k.id])))))
  return { unterwegs, offen, zeilen, seit: seit?.w || 0, bereinigt: bereinigt?.w || 0 }
})

const KINDER = { einheit: [['einheit_uebung', 'einheit_id']], einheit_uebung: [['satz', 'einheit_uebung_id'], ['rueckmeldung', null]] }

/** Stand einer Zeile, auf dem ein Formular aufbaut; geht beim Speichern als basis mit. */
export const standVon = (z) => ({ version: z.version, fremd: z.fremd || 0, rev: z.rev || 0 })
/** Wurde die Zeile seit diesem Stand geändert, auf einem anderen Gerät (fremd) oder in einem anderen Fenster (rev)? */
export const ueberholt = (z, basis) => !!z && !!basis && ((z.fremd || 0) !== basis.fremd || (basis.rev !== undefined && (z.rev || 0) !== basis.rev))
/**
 * Version, auf der eine neue Fassung aufbaut. Ein Formular gibt den Stand beim Öffnen mit (basis, standVon). Wurde die Zeile seither
 * anderswo geändert, baut der Inhalt auf der alten Version auf: Die geht mit, und der Server legt die andere Fassung als Konflikt ab,
 * statt sie still zu überschreiben.
 */
const aufbauend = (alt, basis) => (ueberholt(alt, basis) ? basis.version : alt?.version ?? 0)

/**
 * Schreibt eine oder mehrere Zeilen in einer Transaktion (alle oder keine) mit einer Meldung: je Eintrag {tabelle, id, inhalt, loeschen, basis}
 * liefert inhalt(alt) die neuen Daten (undefined: nichts tun). Fehler meldet 'fehler'. Ergebnis: die gespeicherten Zeilen (oder null).
 */
async function schreiben(eintraege) {
  const zeit = new Date().toISOString()
  const zeilen = []
  let ergebnis
  try {
    ergebnis = await tx(['zeilen', 'korb'], 'readwrite', async (s) => {
      const markieren = async (tab, zid, neu, weg, b) => {
        const alt = await p(s.zeilen.get([tab, zid]))
        if (!alt && weg) return null
        const z = { tabelle: tab, id: zid, daten: neu ?? alt?.daten, version: aufbauend(alt, b), geaendert_geraet: zeit, geloescht: weg, rev: (alt?.rev || 0) + 1, fremd: alt?.fremd || 0 }
        await p(s.zeilen.put(z))
        await p(s.korb.put({ tabelle: tab, id: zid, zeit }))
        zeilen.push(z)
        if (weg) {
          for (const [kind, spalte] of KINDER[tab] || []) {
            const liste = spalte ? (await p(s.zeilen.index('tabelle').getAll(kind))).filter(k => k.daten?.[spalte] === zid && !k.geloescht) : [{ id: zid }]
            for (const k of liste) await markieren(kind, k.id, null, true)
          }
        }
        return z
      }
      const aus = []
      for (const { tabelle, id, inhalt, loeschen = false, basis } of eintraege) {
        const daten = inhalt(await p(s.zeilen.get([tabelle, id])))
        aus.push(daten === undefined ? null : await markieren(tabelle, id, daten, loeschen, basis))
      }
      return aus
    })
  } catch (e) {
    ereignisse.dispatchEvent(new CustomEvent('fehler', { detail: e }))
    throw e
  }
  // Kopie, wie IndexedDB sie ablegt: Der Aufrufer darf seine Daten danach weiter ändern.
  if (zeilen.length) ereignisse.dispatchEvent(new CustomEvent('geaendert', { detail: { lokal: true, zeilen: structuredClone(zeilen) } }))
  return ergebnis
}

/**
 * Speichert eine Zeile (neu oder geändert) und legt sie in den Ausgangskorb. loeschen: Grabstein samt Kindern.
 * basis: Stand der Zeile, auf dem ein Formular aufbaut (standVon beim Öffnen; siehe aufbauend). Ergebnis: die gespeicherte Zeile.
 */
export const speichern = async (tabelle, id, daten, optionen) => (await schreiben([{ tabelle, id, inhalt: () => daten, ...optionen }]))[0]

const mitFeldern = (felder) => (alt) => (alt && !alt.geloescht ? { ...alt.daten, ...felder } : undefined)
/**
 * Ändert einzelne Felder auf dem Stand, der gerade auf dem Gerät liegt (Lesen und Schreiben in einer Transaktion). So
 * überschreibt ein zweiter Aufruf mit dem alten Stand der Seite (Notiz, dann gleich „Beenden“) den ersten nicht.
 * Fehlt die Zeile oder ist sie gelöscht, passiert nichts (Ergebnis null).
 */
export const aendern = async (tabelle, id, felder) => (await schreiben([{ tabelle, id, inhalt: mitFeldern(felder) }]))[0]

/** Zeilen anlegen, wo es sie noch nicht gibt (Prüfen und Schreiben in einer Transaktion): {tabelle, id, daten}. */
export const anlegenAlle = (liste) => schreiben(liste.map(({ tabelle, id, daten }) => ({ tabelle, id, inhalt: (alt) => (alt && !alt.geloescht ? undefined : daten) })))
/** Eine Zeile anlegen, falls es sie nicht gibt. Ergebnis: die Zeile, die jetzt gilt. */
export const anlegen = async (tabelle, id, daten) => (await anlegenAlle([{ tabelle, id, daten }]))[0] || holen(tabelle, id)

/** Mehrere Zeilen, die zusammengehören (eine Einheit mit ihren Übungen): {tabelle, id, daten} wie speichern, {tabelle, id, felder} wie aendern. */
export const speichernAlle = (liste) => schreiben(liste.map(({ tabelle, id, daten, felder }) => ({ tabelle, id, inhalt: felder ? mitFeldern(felder) : () => daten })))

/** Schlüssel der Zeilen, die es nur auf dem Gerät gibt: im Ausgangskorb oder vom Server abgelehnt (nicht übertragen); ein abgelehnter Grabstein enthält nichts mehr. */
async function offeneSchluessel(s) {
  const k = new Set((await p(s.korb.getAllKeys())).map(x => JSON.stringify(x)))
  for (const z of await p(s.zeilen.getAll())) if (z.abgelehnt && !z.geloescht) k.add(JSON.stringify([z.tabelle, z.id]))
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
  nummer++
  return tx(['zeilen', 'korb', 'meta'], 'readwrite', async (s) => {
    const behalten = await offeneSchluessel(s)
    for (const k of await p(s.zeilen.getAllKeys())) if (!behalten.has(JSON.stringify(k))) await p(s.zeilen.delete(k))
    // Bleibt eine abgelehnte Zeile, bleibt auch der Hinweis darauf.
    const abgelehnt = ((await p(s.meta.get('abgelehnt')))?.w || []).filter(x => behalten.has(JSON.stringify([x.tabelle, x.id])))
    await p(s.meta.clear())
    if (abgelehnt.length) await p(s.meta.put({ k: 'abgelehnt', w: abgelehnt }))
    return behalten.size === 0
  })
}

/**
 * Der Server hat alte gelöschte Einträge entfernt und unser Stand ist älter (Antwort „voll“): alle Zeilen ohne offene Änderung durch den
 * vollständigen Bestand des Servers ersetzen (zeilen, stand), in einer Transaktion. Bricht das Laden vorher ab, bleibt der alte Bestand,
 * und das Gerät steht nie mit leerem Verlauf da. Was im Korb liegt, bleibt und geht beim nächsten Abgleich hinaus; abgelehnte Zeilen
 * gibt es nur hier, sie bleiben ebenfalls.
 */
export async function neuAufbauen(bereinigt, zeilen, stand) {
  await tx(['zeilen', 'korb', 'meta'], 'readwrite', async (s) => {
    const korb = new Set((await p(s.korb.getAllKeys())).map(k => JSON.stringify(k))), offen = await offeneSchluessel(s)
    for (const k of await p(s.zeilen.getAllKeys())) if (!offen.has(JSON.stringify(k))) await p(s.zeilen.delete(k))
    await Promise.all(zeilen.filter(z => !korb.has(JSON.stringify([z.tabelle, z.id]))).map(z => zeileAblegen(s, z)))
    for (const [k, w] of [['stand', stand], ['bereinigt', bereinigt || 0]]) await p(s.meta.put({ k, w }))
    await p(s.meta.delete('unvollstaendig'))
  })
  ereignisse.dispatchEvent(new CustomEvent('geaendert', { detail: { lokal: false } }))
}

/**
 * Für abgleich.js: Ergebnisse und Änderungen des Servers übernehmen (in einer Transaktion).
 * mehr: Der Server hat noch weitere Seiten. Beim ersten Abgleich eines Geräts fehlen bis zur letzten Daten (Vermerk „unvollstaendig“).
 * seit: Stand, mit dem gefragt wurde. Hat inzwischen ein anderer Tab den Stand weitergeschrieben, ist diese Antwort älter:
 * dann nur die Ergebnisse der gesendeten Zeilen übernehmen, nicht die Änderungen und den Stand. 'geaendert' kommt nur, wenn
 * sich Zeilen oder Korb wirklich geändert haben (sonst zeichnet jeder Abgleich die Seiten neu).
 */
export async function serverUebernehmen({ seit, gesendet, revs, ergebnisse, aenderungen, stand, mehr = false }) {
  const abgelehnt = [], zeilen = []
  let geaendert = false
  await tx(['zeilen', 'korb', 'meta'], 'readwrite', async (s) => {
    const ablegen = async (z, optionen) => { const neu = await zeileAblegen(s, z, optionen); if (neu) { zeilen.push(neu); geaendert = true } }
    const ausKorb = async (k) => { if (await p(s.korb.get(k))) { await p(s.korb.delete(k)); geaendert = true } }
    const ersetzen = async (z) => { await p(s.zeilen.put(z)); zeilen.push(z) }
    const weg = async ([tabelle, id]) => { await p(s.zeilen.delete([tabelle, id])); zeilen.push({ tabelle, id, geloescht: true }); geaendert = true }
    for (let i = 0; i < ergebnisse.length; i++) {
      const r = ergebnisse[i], g = gesendet[i]
      const k = [g.tabelle, g.id]
      const lokal = await p(s.zeilen.get(k))
      const unveraendert = lokal && (lokal.rev || 0) === revs[i]
      if (r.status === 'abgelehnt') {
        abgelehnt.push({ tabelle: g.tabelle, id: g.id, fehler: r.fehler })
        // Mit aktueller Fassung des Servers (eigene Übung inzwischen geprüft): diese übernehmen, auch wenn die Zeile seither
        // erneut geändert wurde; sonst bliebe das Gerät bei einem alten Stand hängen. Die gesendete Fassung hält der Server als Konflikt.
        if (r.zeile) { await ausKorb(k); await ablegen(r.zeile, { immer: true }); const z = await p(s.zeilen.get(k)); if (z) await ersetzen({ ...z, abgelehnt: r.fehler }); geaendert = true; continue }
        if (unveraendert) { await ausKorb(k); await ersetzen({ ...lokal, abgelehnt: r.fehler }); geaendert = true }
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
        if (lokal && r.zeile && eigen && r.zeile.version > (lokal.version || 0)) await ersetzen({ ...lokal, version: r.zeile.version })
        continue
      }
      await ausKorb(k)
      if (!r.zeile) { if (lokal) await weg(k); continue }
      if (r.zeile.id !== g.id) await weg(k)
      await ablegen(r.zeile, { eigen })
    }
    await p(s.meta.delete('unterwegs')) // Antwort ist da (abgleich.js)
    if ((((await p(s.meta.get('stand')))?.w) || 0) === seit) {
      // Eigene, noch nicht übertragene Änderungen haben Vorrang; der Server entscheidet beim nächsten Senden. Die Anfragen gehen
      // gemeinsam hinaus, statt jede einzeln abzuwarten (bis zu 1.000 Zeilen je Antwort; jede Zeile kommt darin einmal vor).
      const offen = new Set((await p(s.korb.getAllKeys())).map(k => JSON.stringify(k)))
      await Promise.all(aenderungen.filter(z => !offen.has(JSON.stringify([z.tabelle, z.id]))).map(z => ablegen(z)))
      await p(s.meta.put({ k: 'stand', w: stand }))
      if (mehr && !seit) await p(s.meta.put({ k: 'unvollstaendig', w: true }))
      else if (!mehr && await p(s.meta.get('unvollstaendig'))) { await p(s.meta.delete('unvollstaendig')); geaendert = true }
    }
    if (abgelehnt.length) {
      const alt = (await p(s.meta.get('abgelehnt')))?.w || []
      await p(s.meta.put({ k: 'abgelehnt', w: [...alt, ...abgelehnt].slice(-50) }))
      geaendert = true
    }
  })
  if (geaendert || zeilen.length) ereignisse.dispatchEvent(new CustomEvent('geaendert', { detail: { lokal: false, zeilen } }))
  return abgelehnt
}

/**
 * Fassung des Servers ablegen. eigen: Bestätigung einer Fassung dieses Geräts; sonst ersetzt sie den Inhalt (fremd zählt mit).
 * Dieselbe Version mit derselben Gerätezeit ist derselbe Stand und wird übersprungen (immer: trotzdem ersetzen); nach dem Zurückspielen
 * einer Sicherung kann der Server dieselbe Nummer für einen anderen Inhalt vergeben. Eine abgelehnte Bearbeitung gibt es nur hier: Erst eine
 * neuere Fassung ersetzt sie, nicht die alte, die nach einer neuen Anmeldung noch einmal kommt. Eine gelöschte eigene Übung bleibt als Grabstein
 * mit ihren Daten: Der Coach rechnet im Verlauf mit ihr weiter, wie der Server. Ergebnis: die geänderte Zeile (gelöscht: geloescht:
 * true) oder null.
 */
const zeitVon = (z) => (z.geaendert_geraet ? Date.parse(z.geaendert_geraet) : null)
async function zeileAblegen(s, z, { eigen = false, immer = false } = {}) {
  const alt = await p(s.zeilen.get([z.tabelle, z.id]))
  if (z.geloescht && !(z.tabelle === 'eigene_uebung' && z.daten)) { if (!alt) return null; await p(s.zeilen.delete([z.tabelle, z.id])); return { tabelle: z.tabelle, id: z.id, geloescht: true } }
  if (alt && !alt.geloescht === !z.geloescht && !immer && (alt.abgelehnt ? alt.version >= z.version : alt.version === z.version && zeitVon(alt) === zeitVon(z))) return null
  const neu = { tabelle: z.tabelle, id: z.id, daten: z.daten, version: z.version, geaendert_geraet: z.geaendert_geraet, geloescht: !!z.geloescht,
    rev: alt?.rev || 0, fremd: (alt?.fremd || 0) + (alt && !eigen ? 1 : 0) }
  await p(s.zeilen.put(neu))
  return neu
}

/** Eine Zeile, die der Server gerade angelegt hat (z. B. eine Entscheidung des Coachs), sofort auf dem Gerät ablegen. */
export async function ablegen(z) {
  const neu = await tx(['zeilen', 'korb'], 'readwrite', async (s) => !(await p(s.korb.get([z.tabelle, z.id]))) && zeileAblegen(s, z))
  if (neu) ereignisse.dispatchEvent(new CustomEvent('geaendert', { detail: { tabelle: z.tabelle, id: z.id, lokal: false, zeilen: [structuredClone(neu)] } }))
}
