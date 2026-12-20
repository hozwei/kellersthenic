// Zeitrechnung des Coachs ohne Bibliothek (läuft im Browser und im Server). Drei Uhren (Fachkonzept 08, „Drei verschiedene
// Uhren“): Tageswünsche hängen am lokalen Datum des Profils, zwischen zwei Einheiten zählen verstrichene Sekunden, in der
// Einheit die Satzpause. Lokale Daten und Uhrzeiten rechnet Intl mit der Zeitzonendatenbank des Laufzeitsystems.

/** Millisekunden seit 1970 aus ISO-Zeit, Date oder Zahl. */
export const ms = (z) => (typeof z === 'number' ? z : z instanceof Date ? z.getTime() : new Date(z).getTime())
export const STUNDE = 3600 * 1000

// Formate je kanonischem Namen der Zone, dazu die Schreibweisen, unter denen sie angefragt wurden. Beide Speicher sind begrenzt:
// Intl nimmt beliebige Groß- und Kleinschreibung und Versatzangaben (+01:00) an, die Zone kommt im Server aus der Anfrage.
const formate = new Map()
const namen = new Map()
const HOECHSTENS = 256
const merken = (m, k, v) => { if (m.size >= HOECHSTENS) m.delete(m.keys().next().value); m.set(k, v) }
function format(zone) {
  const vorhanden = formate.get(namen.get(zone))
  if (vorhanden) return vorhanden
  const f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short' })
  const kanonisch = f.resolvedOptions().timeZone
  if (!formate.has(kanonisch)) merken(formate, kanonisch, f)
  merken(namen, zone, kanonisch)
  return formate.get(kanonisch) || f
}

/** Gültige IANA-Zeitzone? */
export function zoneGueltig(zone) {
  if (typeof zone !== 'string' || zone.length > 64) return false
  try { format(zone); return true } catch { return false }
}

const TAGE = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }

/** Lokale Teile eines Zeitpunkts: {jahr, monat, tag, stunde, minute, sekunde, wochentag (0 = Sonntag), datum 'JJJJ-MM-TT', minuten (seit Mitternacht)}. */
export function lokal(zeit, zone) {
  const t = Object.fromEntries(format(zone).formatToParts(new Date(ms(zeit))).map(p => [p.type, p.value]))
  const r = { jahr: +t.year, monat: +t.month, tag: +t.day, stunde: +t.hour % 24, minute: +t.minute, sekunde: +t.second, wochentag: TAGE[t.weekday] }
  r.datum = `${t.year}-${t.month}-${t.day}`
  r.minuten = r.stunde * 60 + r.minute
  return r
}

/** Versatz der Zone zu UTC in Millisekunden zum Zeitpunkt. */
function versatz(zeitMs, zone) {
  const l = lokal(zeitMs, zone)
  return Date.UTC(l.jahr, l.monat - 1, l.tag, l.stunde, l.minute, l.sekunde) - Math.floor(zeitMs / 1000) * 1000
}

/** Zeitpunkt (ms) einer lokalen Uhrzeit an einem lokalen Datum. Bei einer Lücke (Umstellung) gilt die spätere Uhrzeit. */
export function lokalZuZeit(datum, zone, stunde = 0, minute = 0) {
  const [j, m, t] = datum.split('-').map(Number)
  const roh = Date.UTC(j, m - 1, t, stunde, minute)
  let z = roh - versatz(roh, zone)
  z = roh - versatz(z, zone)
  return z
}

/** Lokales Datum plus n Tage (Kalender, unabhängig von Umstellungen). */
export function datumPlus(datum, n) {
  const [j, m, t] = datum.split('-').map(Number)
  const d = new Date(Date.UTC(j, m - 1, t + n))
  return d.toISOString().slice(0, 10)
}

/** Beginn des lokalen Tages als Zeitpunkt (ms). */
export const tagesbeginn = (datum, zone) => lokalZuZeit(datum, zone, 0, 0)

/** Verstrichene Stunden zwischen zwei Zeitpunkten. */
export const stundenZwischen = (von, bis) => (ms(bis) - ms(von)) / STUNDE
