// Eigene Übungen für den Coach auf dem Gerät: die eigenen aus IndexedDB (auch gelöschte, sie stehen im Verlauf) und die
// freigegebenen aus dem Offline-Index, als Übersichtszeilen, die der Coach nie selbst wählt (nur frühere Belastung).
import { alle } from './speicher.js'
import { eigeneUebersicht } from '../../gemeinsam/coach/eigene.js'

export async function alleEigenen(ix) {
  const meine = (await alle('eigene_uebung', { mitGeloeschten: true }).catch(() => [])).filter(z => z.daten)
  const ids = new Set(meine.map(z => z.id))
  const zeilen = [...meine.map(z => ({ id: z.id, ...z.daten })), ...(ix?.eigene?.uebungen || []).filter(x => !ids.has(x.id))]
  return zeilen.map(x => ({ ...eigeneUebersicht(x), waehlbar: false }))
}
