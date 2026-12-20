// Abgleich mit dem Server: schickt den Ausgangskorb an POST /api/v1/abgleich und übernimmt die Antwort.
// Läuft beim Start, wenn das Netz zurückkommt, kurz nach jeder Änderung und regelmäßig im Hintergrund.
import { api } from './api.js'
import { ereignisse, holen, korb, metaLesen, neuAufbauen, offenFuer, serverUebernehmen } from './speicher.js'

// Eltern vor Kindern (wie der Server): so kommt beim Senden in Teilen nie ein Satz vor seiner Einheit an.
const REIHE = ['profil', 'messwert', 'eigene_uebung', 'vorlage', 'einheit', 'einheit_uebung', 'satz', 'rueckmeldung', 'geraeteauswahl', 'ziel', 'sporttag', 'test_ergebnis', 'coach_zustand', 'entscheidung']

const TEIL = 200
let laeuft = null
let zeitgeber = null
export const zustand = { laeuft: false, offen: 0, fehler: null, zuletzt: null, konflikte: 0, abgemeldet: false }
export const status = new EventTarget()
const melden = (z) => { Object.assign(zustand, z); status.dispatchEvent(new Event('status')) }

async function einmal() {
  let runden = 0
  for (;;) {
    const offen = await korb()
    offen.sort((a, b) => REIHE.indexOf(a.tabelle) - REIHE.indexOf(b.tabelle) || (a.zeit < b.zeit ? -1 : a.zeit > b.zeit ? 1 : 0))
    const teil = offen.slice(0, TEIL)
    const benutzer = offenFuer()
    if (!benutzer) return
    const gesendet = [], revs = []
    for (const k of teil) {
      const z = await holen(k.tabelle, k.id)
      if (!z) continue
      revs.push(z.rev || 0)
      gesendet.push({ tabelle: z.tabelle, id: z.id, version_basis: z.version || null, daten: z.geloescht ? null : z.daten, geaendert_geraet: z.geaendert_geraet, geloescht: !!z.geloescht })
    }
    const seit = (await metaLesen('stand')) || 0
    const bereinigt = (await metaLesen('bereinigt')) || 0
    const r = await api('/abgleich', { methode: 'POST', daten: { seit, bereinigt, benutzer_id: benutzer, aenderungen: gesendet }, frist: 60000 })
    // Inzwischen abgemeldet oder anderes Konto geöffnet: die Antwort gehört nicht in diese Datenbank.
    if (offenFuer() !== benutzer) return
    await serverUebernehmen({ gesendet, revs, ergebnisse: r.ergebnisse, aenderungen: r.aenderungen, stand: r.stand })
    if (r.voll) { await neuAufbauen(r.bereinigt); if (++runden > 50) break; continue }
    melden({ konflikte: r.konflikte })
    if (++runden > 50) break
    if (!r.mehr && offen.length <= TEIL) break
  }
}

/** Abgleich jetzt (läuft schon einer, wartet man auf ihn). */
export function abgleichen() {
  if (laeuft) return laeuft
  melden({ laeuft: true })
  laeuft = einmal()
    .then(() => melden({ fehler: null, zuletzt: new Date(), abgemeldet: false }))
    .catch(e => melden({ fehler: e.status === 0 ? 'offline' : e.message, abgemeldet: e.status === 401 }))
    .finally(async () => { laeuft = null; melden({ laeuft: false, offen: (await korb().catch(() => [])).length }) })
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
