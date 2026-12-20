// Zugriff auf die API. Schreibende Anfragen senden JSON; der Server prüft die Herkunft.
import { offenFuer } from './speicher.js'
import { t } from './sprache.js'

export class ApiFehler extends Error {
  constructor(status, daten) { super(daten?.meldung || String(status)); this.status = status; this.schluessel = daten?.fehler }
}
/**
 * frist: Millisekunden bis zum Abbruch; eine Zeitüberschreitung gilt wie fehlendes Netz (Status 0).
 * Die Daten auf dem Gerät gehören einem Konto: Wird während der Anfrage abgemeldet oder ein anderes Konto geöffnet, gehört die
 * Antwort nicht mehr dazu (sonst landet sie z. B. als Entscheidung des Coachs beim neuen Konto) und gilt als Fehler 409.
 * trotzWechsel: Antwort trotzdem liefern (Prüfen des Kontos und Abmelden behandeln den Wechsel selbst).
 */
export async function api(pfad, { methode = 'GET', daten, frist = 15000, trotzWechsel = false } = {}) {
  const fuer = offenFuer()
  let antwort
  try {
    antwort = await fetch('/api/v1' + pfad, {
      method: methode, credentials: 'same-origin', signal: AbortSignal.timeout(frist),
      headers: daten !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: daten !== undefined ? JSON.stringify(daten) : undefined
    })
  } catch { throw new ApiFehler(0, { meldung: null, fehler: 'offline' }) }
  const json = antwort.status === 204 ? null : await antwort.json().catch(() => null)
  if (!trotzWechsel && fuer && offenFuer() !== fuer) throw new ApiFehler(409, { fehler: 'abgleich.anderes_konto', meldung: t('abgleich.anderes_konto') })
  if (!antwort.ok) throw new ApiFehler(antwort.status, json)
  return json
}
