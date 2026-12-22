// Ungesicherte Formulare (eigene Einheit, eigene Übung) bleiben auf dem Gerät, auch über „Zurück“ und einen Neustart hinweg.
// Sie verschwinden beim Sichern, beim Verwerfen und beim Abmelden (wie alle Merker ks.*).
const schluessel = (art, id) => 'ks.entwurf.' + art + '.' + id
export const entwurfLesen = (art, id) => { try { return JSON.parse(localStorage.getItem(schluessel(art, id))) } catch { return null } }
/** w null: Entwurf wegwerfen. */
export const entwurfSetzen = (art, id, w) => { try { if (w) localStorage.setItem(schluessel(art, id), JSON.stringify(w)); else localStorage.removeItem(schluessel(art, id)) } catch {} }
