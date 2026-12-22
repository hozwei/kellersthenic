// Beginn und Ende einer Einheit aus Tag und Uhrzeit (Zeitzone des Geräts) mit den Grenzen beim Eintragen. Ohne Oberfläche; Fehler sind
// Textschlüssel.

/** Länger dauert keine Einheit. Bis dahin gehört ein Ende vor dem Beginn zum Tag danach (Einheit über Mitternacht), sonst ist es vertippt. */
export const EINHEIT_MAX_MIN = 600
const zweistellig = (n) => String(n).padStart(2, '0')
/** „09:05“ für ein Zeitfeld. */
export const uhrVon = (zeit) => { const d = new Date(zeit); return zweistellig(d.getHours()) + ':' + zweistellig(d.getMinutes()) }
/** Zeitpunkt aus Tag (JJJJ-MM-TT) und „HH:MM“; null, wenn eines davon fehlt. */
export function zeitpunkt(tag, uhr) { const d = new Date(tag + 'T' + uhr + ':00'); return Number.isNaN(d.getTime()) ? null : d }

/**
 * Ende als Uhrzeit zum Beginn (Date) und seinem Tag. Ein Zeitfeld kennt keine Sekunden: In der Minute des Beginns endet die Einheit mit ihm.
 * Ergebnis {ende} oder {fehler}.
 */
export function endeUm(beginn, tag, uhr, jetzt = Date.now()) {
  const d = zeitpunkt(tag, uhr)
  if (!d) return { fehler: 'einheit.zeit_fehlt' }
  if (d < beginn && beginn.getTime() - d.getTime() < 60_000) return { ende: new Date(beginn) }
  if (d < beginn) {
    d.setDate(d.getDate() + 1)
    if (d.getTime() - beginn.getTime() > EINHEIT_MAX_MIN * 60_000) return { fehler: 'einheit.zeit_vorher' }
  }
  return d.getTime() > jetzt ? { fehler: 'einheit.zeit_zukunft' } : { ende: d }
}
/** Ende nach einer Dauer in Minuten (Training nachtragen). Ergebnis {ende} oder {fehler}. */
export function endeNach(beginn, minuten, jetzt = Date.now()) {
  if (!(minuten >= 1 && minuten <= EINHEIT_MAX_MIN)) return { fehler: 'training.nachtragen_grenze' }
  const ende = new Date(beginn.getTime() + Math.round(minuten) * 60_000)
  return ende.getTime() > jetzt ? { fehler: 'einheit.zeit_zukunft' } : { ende }
}
