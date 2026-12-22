// Der Ort, an dem heute trainiert wird: auf diesem Gerät gemerkt, sonst der letzten Einheit.
const ORT = 'ks.coach.ort'
export const ortLesen = () => { try { return localStorage.getItem(ORT) } catch { return null } }
export const ortMerken = (id) => { try { if (id === null) localStorage.removeItem(ORT); else localStorage.setItem(ORT, id) } catch {} }
/** Der Ort für heute: der gemerkte, sonst der letzten Einheit, sonst der erste. */
export function ortFuer(orte, einheiten = []) {
  const gibt = (id) => orte.some(o => o.id === id)
  const letzte = [...einheiten].sort((a, b) => (a.daten.begonnen_am < b.daten.begonnen_am ? 1 : -1)).find(e => gibt(e.daten.ort_id))?.daten.ort_id
  return [ortLesen(), letzte].find(gibt) ?? orte[0]?.id ?? null
}
