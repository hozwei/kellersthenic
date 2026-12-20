// Zugriff auf die API. Schreibende Anfragen senden JSON; der Server prüft die Herkunft.
export class ApiFehler extends Error {
  constructor(status, daten) { super(daten?.meldung || String(status)); this.status = status; this.schluessel = daten?.fehler }
}
/** frist: Millisekunden bis zum Abbruch; eine Zeitüberschreitung gilt wie fehlendes Netz (Status 0). */
export async function api(pfad, { methode = 'GET', daten, frist = 15000 } = {}) {
  let antwort
  try {
    antwort = await fetch('/api/v1' + pfad, {
      method: methode, credentials: 'same-origin', signal: AbortSignal.timeout(frist),
      headers: daten !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: daten !== undefined ? JSON.stringify(daten) : undefined
    })
  } catch { throw new ApiFehler(0, { meldung: null, fehler: 'offline' }) }
  if (antwort.status === 204) return null
  const json = await antwort.json().catch(() => null)
  if (!antwort.ok) throw new ApiFehler(antwort.status, json)
  return json
}
