// Quelle bei einer einzelnen Übung (Anforderung „Quellen als Dank“, 20.12.2026): Eine Ausführung nennt ihre Fundstelle nur,
// wenn die Quelle etwas Eigenes beigetragen hat (eine besondere Variante, eine Progression oder eine Methode). Allgemein
// bekannte Grundübungen wie Liegestütz, Kniebeuge oder Klimmzug und ihre bloßen Griff-, Stand- oder Winkelvarianten haben
// keine. Grundlage ist die Einordnung des Katalogs (ordnung.zuordnung) und die Fundstelle (quelle) der Ausführung; Dateien
// der Quellen gibt es nie (im Repo ersetzt werkzeuge/repo-bauen.mjs den Dateinamen durch Titel, Urheber und Ausgabe).
// Gemeinsam für App und Server, ohne Abhängigkeit.

/**
 * Einordnungen mit eigenem Beitrag der Quelle (Katalog 1.33: Lernschritt, Tempo/Halt/Teilweg, Quellennachweis). „Variante“
 * gehört nicht dazu (21.12.2026, auf die Frage nach Varianten wie „Bulgarische Kniebeuge mit zwei Kurzhanteln“:
 * „Ohne Varianten“).
 */
export const MIT_BEITRAG = ['Lernschritt', 'Tempo, Halt oder Teilweg', 'Quellennachweis']

const NUR_HTTPS = /^https:\/\/[^\s<>"]+$/
const text = (v, max = 300) => (typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, max) : null)
const gleich = (a, b) => !!a && !!b && a.localeCompare(b, 'de', { sensitivity: 'base' }) === 0

/**
 * Einzelquelle einer Katalog-Ausführung oder null. Ergebnis: {werk, urheber, ausgabe, stelle, seite, pdfSeite, url, anbieter}.
 * werk ist der Titel des Buchs bzw. der Seite; stelle der Abschnitt oder Originalname; seite die gedruckte Seite, pdfSeite
 * die Seite der PDF-Fassung, wenn keine gedruckte belegt ist.
 */
export function einzelquelle(u) {
  const q = u?.quelle
  if (!q || typeof q !== 'object') return null
  const zuordnung = u.ordnung?.zuordnung
  if (!MIT_BEITRAG.includes(zuordnung)) return null
  // Heißt die Ausführung wie ihre Grundübung (z. B. „Klimmzug“), ist sie allgemein bekannt.
  if (gleich(text(u.name), text(u.ordnung?.grunduebung))) return null
  const url = typeof q.url === 'string' && NUR_HTTPS.test(q.url) ? q.url : null
  let anbieter = null
  if (url) try { anbieter = new URL(url).hostname.replace(/^www\./, '') } catch { anbieter = null }
  const werk = text(q.titel) || (url ? text(q.kapitel) : null)
  // Gedruckte Seite nur, wenn sie belegt ist; sonst die Seite der PDF-Fassung, ausdrücklich als solche (sie weicht oft ab)
  const seite = Number.isInteger(q.druckseite) ? q.druckseite : null
  const pdfSeite = seite === null && !url && Number.isInteger(q.pdf_von) ? q.pdf_von : null
  const stelle = text(q.originalname) && !gleich(text(q.originalname), werk) ? text(q.originalname) : (text(q.stelle) && !gleich(text(q.stelle), werk) ? text(q.stelle) : null)
  // Ohne Werk und ohne Link ist nichts zu nennen (Arbeitskopie ohne Titel der Bücher: nur Abschnitt, das reicht nicht).
  if (!werk && !url) return null
  return { werk, urheber: text(q.urheber), ausgabe: text(q.ausgabe), stelle, seite, pdfSeite, url, anbieter }
}
