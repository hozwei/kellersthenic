// Abgleich mit dem Server: schickt den Ausgangskorb an POST /api/v1/abgleich und übernimmt die Antwort.
// Läuft beim Start, wenn das Netz zurückkommt, kurz nach jeder Änderung und regelmäßig im Hintergrund. Je Konto läuft in allen
// Tabs höchstens einer zur Zeit (Web Locks), damit kein Tab eine ältere Antwort über eine neuere schreibt.
import { api } from './api.js'
import { ereignisse, korb, metaLesen, metaSchreiben, neuAufbauen, offenFuer, sendestand, serverUebernehmen } from './speicher.js'

// Eltern vor Kindern (wie der Server): so kommt beim Senden in Teilen nie ein Satz vor seiner Einheit an.
const REIHE = ['profil', 'messwert', 'eigene_uebung', 'ziel', 'unterziel', 'vorlage', 'einheit', 'einheit_uebung', 'satz', 'rueckmeldung', 'geraeteauswahl', 'sporttag', 'test_ergebnis', 'coach_zustand', 'entscheidung']

const ordnung = (a, b) => REIHE.indexOf(a.tabelle) - REIHE.indexOf(b.tabelle) || (a.zeit < b.zeit ? -1 : a.zeit > b.zeit ? 1 : 0)

const TEIL = 200
// Größe eines Teils in Bytes: deutlich unter der Grenze des Servers (4 MB). Weist der Server oder ein Proxy davor einen Teil als
// zu groß ab (413), gilt danach die Hälfte.
let teilBytes = 2_000_000
const bytes = (x) => new TextEncoder().encode(JSON.stringify(x)).length
let laeuft = null
let danach = null
let zeitgeber = null
const ANFANG = { laeuft: false, offen: 0, fehler: null, zuletzt: null, konflikte: 0, ausgelassen: [], abgemeldet: false }
/**
 * Stand für das geöffnete Konto; zuletzt: letzter vollständiger Abgleich seit dem Öffnen. ausgelassen: Einträge {tabelle, id}, die weder Server
 * noch Proxy annehmen; sie warten auf dem Gerät und halten die übrigen nicht auf.
 */
export const zustand = { ...ANFANG }
export const status = new EventTarget()
const melden = (z) => { Object.assign(zustand, z); status.dispatchEvent(new Event('status')) }

/** Ein Abgleich je Konto zur Zeit, auch über Tabs hinweg (ohne Web Locks nur je Tab). */
const sperre = (benutzer, fn) => (navigator.locks?.request ? navigator.locks.request('ks-abgleich-' + benutzer, fn) : fn())

const anfragen = (benutzer, daten) => api('/abgleich', { methode: 'POST', daten: { ...daten, benutzer_id: benutzer }, frist: 60000 })
const kennung = (z) => z.tabelle + ':' + z.id
/** Ein abgewiesener Eintrag bleibt einen Tag liegen, dann geht er noch einmal hinaus (der Proxy kann inzwischen anders entscheiden). */
const PAUSE_MS = 24 * 3600 * 1000
/** Verweist die Zeile auf eine, die der Server nicht hat? Sie würde abgelehnt, solange jene fehlt. */
const haengtAn = (z, fehlen) => fehlen.has(z.id) || Object.entries(z.daten || {}).some(([k, v]) => k.endsWith('_id') && fehlen.has(v))

async function einmal(benutzer) {
  let runden = 0, anzahl = TEIL, inhaltSchuld = false
  // Einzeln abgewiesene Einträge: Kennung → {rev, am}; sie zählen, bis die Zeile sich ändert oder die Pause um ist.
  const abgewiesen = (await metaLesen('abgewiesen')) || {}
  const wartet = (z) => { const x = abgewiesen[kennung(z)]; return !!x && x.rev === (z.rev || 0) && Date.now() - x.am < PAUSE_MS }
  for (;;) {
    // Antwort auf das letzte Senden nie angekommen (Netz weg, App beendet): genau dasselbe noch einmal schicken (unterwegs). Der Server
    // erkennt es unverändert wieder; eine seither erneut geänderte Zeile bekäme sonst einen Konflikt mit sich selbst.
    const { unterwegs, offen, zeilen, seit, bereinigt } = await sendestand(ordnung, Object.keys(abgewiesen).length ? Infinity : TEIL)
    if (offenFuer() !== benutzer) return
    const { gesendet, revs } = unterwegs || { gesendet: [], revs: [] }
    let groesse = 0, genommen = 0
    const ausgelassen = [], fehlen = new Set()
    for (const z of zeilen) {
      if (gesendet.length >= anzahl) break
      if (z && (wartet(z) || haengtAn(z, fehlen))) { ausgelassen.push({ tabelle: z.tabelle, id: z.id }); if (!z.version) fehlen.add(z.id) }
      else if (z) {
        const e = { tabelle: z.tabelle, id: z.id, version_basis: z.version || null, daten: z.geloescht ? null : z.daten, geaendert_geraet: z.geaendert_geraet, geloescht: !!z.geloescht }
        const n = bytes(e)
        if (gesendet.length && groesse + n > teilBytes) break
        groesse += n
        revs.push(z.rev || 0)
        gesendet.push(e)
      }
      genommen++
    }
    if (!unterwegs && gesendet.length) await metaSchreiben('unterwegs', { gesendet, revs })
    let r
    try {
      r = await anfragen(benutzer, { seit, bereinigt, aenderungen: gesendet })
    } catch (e) {
      if (e.status >= 400 && e.status < 500 && offenFuer() === benutzer) await metaSchreiben('unterwegs', null) // abgewiesen: nichts übernommen
      const zuGross = e.status === 413
      if (!(zuGross || e.status === 400 || e.status === 403) || !gesendet.length || ++runden > 50) throw e
      // Zu groß für Server oder Proxy: dieselben Einträge in kleineren Teilen
      if (zuGross && gesendet.length > 1) { teilBytes = Math.max(1000, Math.floor(groesse / 2)); continue }
      // Der ganze Teil ist abgewiesen (Schutzregel eines Proxys, Text sieht wie ein Angriff aus). Geht es ohne Einträge, liegt es am
      // Inhalt: halbieren, bis der eine Eintrag feststeht. Sonst ist der Weg zum Server gesperrt, und kein Eintrag kann etwas dafür.
      if (!zuGross && !inhaltSchuld) {
        const l = await anfragen(benutzer, { seit, bereinigt, aenderungen: [] })
        if (offenFuer() !== benutzer) return
        if (!l.voll) await serverUebernehmen({ seit, gesendet: [], revs: [], ergebnisse: [], aenderungen: l.aenderungen, stand: l.stand, mehr: l.mehr })
        inhaltSchuld = true
      }
      if (gesendet.length > 1) { anzahl = Math.ceil(gesendet.length / 2); continue }
      abgewiesen[kennung(gesendet[0])] = { rev: revs[0], am: Date.now() }
      await metaSchreiben('abgewiesen', abgewiesen)
      anzahl = TEIL
      continue
    }
    // Inzwischen abgemeldet oder anderes Konto geöffnet: die Antwort gehört nicht in diese Datenbank.
    if (offenFuer() !== benutzer) return
    await serverUebernehmen({ seit, gesendet, revs, ergebnisse: r.ergebnisse, aenderungen: r.aenderungen, stand: r.voll ? seit : r.stand, mehr: r.mehr })
    if (r.voll) {
      // Alles neu laden: erst sämtliche Seiten holen, dann in einem Schritt ersetzen. Reißt es ab, bleibt der Bestand, wie er ist.
      const alles = []
      let q = { stand: 0 }
      do {
        q = await anfragen(benutzer, { seit: q.stand, bereinigt: r.bereinigt, aenderungen: [] })
        if (offenFuer() !== benutzer) return
        alles.push(...q.aenderungen)
      } while (q.mehr)
      await neuAufbauen(r.bereinigt, alles, q.stand)
      if (++runden > 50) break
      continue
    }
    for (const g of gesendet) if (abgewiesen[kennung(g)]) { delete abgewiesen[kennung(g)]; await metaSchreiben('abgewiesen', abgewiesen) }
    if (!unterwegs) melden({ ausgelassen })
    melden({ konflikte: r.konflikte })
    if (++runden > 50) break
    if (!unterwegs && !r.mehr && genommen === offen.length) break
  }
}

/** Abgleich jetzt. Läuft schon einer, folgt ihm genau ein weiterer: er schickt, was währenddessen geändert wurde. */
export function abgleichen() {
  if (laeuft) return (danach ??= laeuft.then(() => { danach = null; return abgleichen() }))
  const benutzer = offenFuer()
  if (!benutzer) return Promise.resolve() // keine Datenbank offen (abgemeldet, auch in einem anderen Tab): nicht „Abgeglichen“ melden
  // Inzwischen abgemeldet oder ein anderes Konto geöffnet: Das Ergebnis sagt über das jetzige nichts.
  const meins = () => offenFuer() === benutzer
  melden({ laeuft: true })
  laeuft = (async () => {
    try {
      await sperre(benutzer, () => einmal(benutzer))
      if (meins()) melden({ fehler: null, zuletzt: new Date(), abgemeldet: false })
    } catch (e) {
      // 401: Sitzung beendet; 409: die Sitzung gehört inzwischen einem anderen Konto (anderer Tab). Die App prüft das Konto neu.
      if (meins()) melden({ fehler: e.status === 0 ? 'offline' : e.message, abgemeldet: e.status === 401 || e.schluessel === 'abgleich.anderes_konto' })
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

/** Beim Abmelden und beim Wechsel des Kontos. Der Stand beginnt von vorn: Sonst gälte das nächste Konto schon als abgeglichen, bevor seine Daten da sind. */
export function anhalten() { clearInterval(zeitgeber); zeitgeber = null; melden({ ...ANFANG, laeuft: !!laeuft }) }
