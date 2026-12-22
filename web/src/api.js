// Zugriff auf die API. Schreibende Anfragen senden JSON; der Server prüft die Herkunft.
import { offenFuer } from './speicher.js'
import { t } from './sprache.js'

// Zählt die eigenen Schreibanfragen (Geräte, Orte, Katalog, eigene Übungen …): Wer eine Antwort länger zeigt, erkennt daran,
// dass sie überholt sein kann. Abgleich und Vorschlag ändern daran nichts.
let geschrieben = 0
export const schreibstand = () => geschrieben
const ZAEHLT_NICHT = ['/abgleich', '/coach/vorschlag', '/ich/konflikte/gesehen']

export class ApiFehler extends Error {
  constructor(status, daten) { super(daten?.meldung || (status ? t('fehler.antwort', { status }) : '0')); this.status = status; this.schluessel = daten?.fehler }
}
/**
 * Ohne brauchbare Antwort des Servers: kein Netz, Zeitüberschreitung, Server oder Proxy gestört (auch 502–504), überlastet. Eine
 * Ablehnung ohne eigene Kennung (Sperrseite einer Schutzregel, 403) kommt vom Proxy davor und sagt nichts über die Anfrage.
 */
export const ohneServer = (e) => e.status === 0 || e.status === 429 || e.status >= 500 || (e instanceof ApiFehler && !e.schluessel)
/**
 * frist: Millisekunden bis zum Abbruch; eine Zeitüberschreitung gilt wie fehlendes Netz (Status 0).
 * Die Daten auf dem Gerät gehören einem Konto: Wird während der Anfrage abgemeldet oder ein anderes Konto geöffnet, gehört die
 * Antwort nicht mehr dazu (sonst landet sie z. B. als Entscheidung des Coachs beim neuen Konto) und gilt als Fehler 409.
 * trotzWechsel: Antwort trotzdem liefern (Prüfen des Kontos und Abmelden behandeln den Wechsel selbst).
 */
export async function api(pfad, { methode = 'GET', daten, frist = 15000, trotzWechsel = false } = {}) {
  const fuer = offenFuer()
  const schreibt = methode !== 'GET' && !ZAEHLT_NICHT.includes(pfad)
  if (schreibt) geschrieben++
  let antwort
  try {
    antwort = await fetch('/api/v1' + pfad, {
      method: methode, credentials: 'same-origin', signal: AbortSignal.timeout(frist),
      headers: daten !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: daten !== undefined ? JSON.stringify(daten) : undefined
    })
  } catch { throw new ApiFehler(0, { meldung: null, fehler: 'offline' }) } finally { if (schreibt) geschrieben++ }
  const json = antwort.status === 204 ? null : await antwort.json().catch(() => undefined)
  // Der Server antwortet mit JSON (oder 204). Eine andere Antwort mit 2xx kommt nicht von ihm (Prüf- oder Wartungsseite eines Proxys)
  // oder ist unterwegs abgerissen: wie ohne Netz.
  if (antwort.ok && antwort.status !== 204 && (json === undefined || !(antwort.headers.get('content-type') || '').startsWith('application/json'))) throw new ApiFehler(0, { meldung: null, fehler: 'offline' })
  if (!trotzWechsel && fuer && offenFuer() !== fuer) throw new ApiFehler(409, { fehler: 'abgleich.anderes_konto', meldung: t('abgleich.anderes_konto') })
  if (!antwort.ok) throw new ApiFehler(antwort.status, json)
  return json
}
