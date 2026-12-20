// Abgleich mit dem Server: schickt den Ausgangskorb an POST /api/v1/abgleich und übernimmt die Antwort.
// Läuft beim Start, wenn das Netz zurückkommt, kurz nach jeder Änderung und regelmäßig im Hintergrund. Je Konto läuft in allen
// Tabs höchstens einer zur Zeit (Web Locks), damit kein Tab eine ältere Antwort über eine neuere schreibt.
import { api } from './api.js'
import { ereignisse, holen, korb, metaLesen, neuAufbauen, offenFuer, serverUebernehmen } from './speicher.js'

// Eltern vor Kindern (wie der Server): so kommt beim Senden in Teilen nie ein Satz vor seiner Einheit an.
const REIHE = ['profil', 'messwert', 'eigene_uebung', 'vorlage', 'einheit', 'einheit_uebung', 'satz', 'rueckmeldung', 'geraeteauswahl', 'ziel', 'sporttag', 'test_ergebnis', 'coach_zustand', 'entscheidung']

const TEIL = 200
// Größe eines Teils in Bytes: deutlich unter der Grenze des Servers (4 MB). Weist der Server oder ein Proxy davor einen Teil als
// zu groß ab (413), gilt danach die Hälfte.
let teilBytes = 2_000_000
const bytes = (x) => new TextEncoder().encode(JSON.stringify(x)).length
let laeuft = null
let danach = null
let zeitgeber = null
export const zustand = { laeuft: false, offen: 0, fehler: null, zuletzt: null, konflikte: 0, abgemeldet: false }
export const status = new EventTarget()
const melden = (z) => { Object.assign(zustand, z); status.dispatchEvent(new Event('status')) }

/** Ein Abgleich je Konto zur Zeit, auch über Tabs hinweg (ohne Web Locks nur je Tab). */
const sperre = (benutzer, fn) => (navigator.locks?.request ? navigator.locks.request('ks-abgleich-' + benutzer, fn) : fn())

async function einmal(benutzer) {
  let runden = 0
  for (;;) {
    const offen = await korb()
    offen.sort((a, b) => REIHE.indexOf(a.tabelle) - REIHE.indexOf(b.tabelle) || (a.zeit < b.zeit ? -1 : a.zeit > b.zeit ? 1 : 0))
    if (offenFuer() !== benutzer) return
    const gesendet = [], revs = []
    let groesse = 0, genommen = 0
    for (const k of offen) {
      if (gesendet.length >= TEIL) break
      const z = await holen(k.tabelle, k.id)
      if (z) {
        const e = { tabelle: z.tabelle, id: z.id, version_basis: z.version || null, daten: z.geloescht ? null : z.daten, geaendert_geraet: z.geaendert_geraet, geloescht: !!z.geloescht }
        const n = bytes(e)
        if (gesendet.length && groesse + n > teilBytes) break
        groesse += n
        revs.push(z.rev || 0)
        gesendet.push(e)
      }
      genommen++
    }
    const seit = (await metaLesen('stand')) || 0
    const bereinigt = (await metaLesen('bereinigt')) || 0
    let r
    try {
      r = await api('/abgleich', { methode: 'POST', daten: { seit, bereinigt, benutzer_id: benutzer, aenderungen: gesendet }, frist: 60000 })
    } catch (e) {
      // Zu groß für Server oder Proxy: dieselben Einträge in kleineren Teilen
      if (e.status === 413 && gesendet.length > 1 && ++runden <= 50) { teilBytes = Math.max(1000, Math.floor(groesse / 2)); continue }
      throw e
    }
    // Inzwischen abgemeldet oder anderes Konto geöffnet: die Antwort gehört nicht in diese Datenbank.
    if (offenFuer() !== benutzer) return
    await serverUebernehmen({ seit, gesendet, revs, ergebnisse: r.ergebnisse, aenderungen: r.aenderungen, stand: r.stand })
    if (r.voll) { await neuAufbauen(r.bereinigt); if (++runden > 50) break; continue }
    melden({ konflikte: r.konflikte })
    if (++runden > 50) break
    if (!r.mehr && genommen === offen.length) break
  }
}

/** Abgleich jetzt. Läuft schon einer, folgt ihm genau ein weiterer: er schickt, was währenddessen geändert wurde. */
export function abgleichen() {
  if (laeuft) return (danach ??= laeuft.then(() => { danach = null; return abgleichen() }))
  const benutzer = offenFuer()
  melden({ laeuft: true })
  laeuft = (async () => {
    try {
      if (benutzer) await sperre(benutzer, () => einmal(benutzer))
      melden({ fehler: null, zuletzt: new Date(), abgemeldet: false })
    } catch (e) {
      // 401: Sitzung beendet; 409: die Sitzung gehört inzwischen einem anderen Konto (anderer Tab). Die App prüft das Konto neu.
      melden({ fehler: e.status === 0 ? 'offline' : e.message, abgemeldet: e.status === 401 || e.schluessel === 'abgleich.anderes_konto' })
    }
    const offen = (await korb().catch(() => [])).length
    laeuft = null
    melden({ laeuft: false, offen, abgemeldet: false })
  })()
  return laeuft
}

/** Startet die Auslöser: Netz zurück, Änderung (nach 1,5 s), sichtbare Seite, alle 2 Minuten. */
let gestartet = false
export function starten() {
  if (gestartet) {
    if (!zeitgeber) zeitgeber = setInterval(() => { if (navigator.onLine !== false) abgleichen() }, 120_000)
    return abgleichen()
  }
  gestartet = true
  let warte = null
  ereignisse.addEventListener('geaendert', (e) => {
    korb().then(k => melden({ offen: k.length })).catch(() => {})
    if (!e.detail?.lokal) return
    clearTimeout(warte)
    warte = setTimeout(() => abgleichen(), 1500)
  })
  addEventListener('online', () => abgleichen())
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') abgleichen() })
  clearInterval(zeitgeber)
  zeitgeber = setInterval(() => { if (navigator.onLine !== false) abgleichen() }, 120_000)
  return abgleichen()
}

export function anhalten() { clearInterval(zeitgeber); zeitgeber = null }
