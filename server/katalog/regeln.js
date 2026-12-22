// Katalogregeln des Servers: die Gerätezuordnung liegt in gemeinsam/coach/geraete.js (Server und Browser),
// hier nur die Prüfsumme über das kanonische JSON (node:crypto).
import { createHash } from 'node:crypto'
export { FUNKTIONEN, TYPEN, STANDARDGERAETE, anforderungen, STATUS, bewerten } from '../../gemeinsam/coach/geraete.js'

/** JSON mit sortierten Schlüsseln, damit die Prüfsumme nicht von der Reihenfolge abhängt. */
export function kanonisch(w) {
  if (Array.isArray(w)) return '[' + w.map(kanonisch).join(',') + ']'
  if (w && typeof w === 'object') return '{' + Object.keys(w).sort().map(k => JSON.stringify(k) + ':' + kanonisch(w[k])).join(',') + '}'
  return JSON.stringify(w)
}
export const pruefsumme = (w) => createHash('sha256').update(kanonisch(w)).digest('hex')

