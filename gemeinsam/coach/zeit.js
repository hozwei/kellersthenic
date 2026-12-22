// Zeitrechnung des Coachs ohne Bibliothek (läuft im Browser und im Server). Drei Uhren (Fachkonzept 08, „Drei verschiedene
// Uhren“): Tageswünsche hängen am lokalen Datum des Profils, zwischen zwei Einheiten zählen verstrichene Sekunden, in der
// Einheit die Satzpause. Lokale Daten und Uhrzeiten rechnet Intl mit der Zeitzonendatenbank des Laufzeitsystems.

/** Millisekunden seit 1970 aus ISO-Zeit, Date oder Zahl. */
export const ms = (z) => (typeof z === 'number' ? z : z instanceof Date ? z.getTime() : new Date(z).getTime())
export const STUNDE = 3600 * 1000

const TAG = 24 * STUNDE

// Je kanonischem Namen der Zone das Format und die Versätze an den Blockgrenzen (unten), dazu die Schreibweisen, unter denen sie
// angefragt wurde. Alle Speicher sind begrenzt: Intl nimmt beliebige Groß- und Kleinschreibung und Versatzangaben (+01:00) an,
// die Zone kommt im Server aus der Anfrage.
const zonen = new Map()
const namen = new Map()
const HOECHSTENS = 256
const merken = (m, k, v, hoechstens = HOECHSTENS) => { if (m.size >= hoechstens) m.delete(m.keys().next().value); m.set(k, v); return v }
function eintrag(zone) {
  const vorhanden = zonen.get(namen.get(zone))
  if (vorhanden) return vorhanden
  const f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short' })
  const kanonisch = f.resolvedOptions().timeZone
  const e = zonen.get(kanonisch) || merken(zonen, kanonisch, { f, raender: new Map() })
  merken(namen, zone, kanonisch)
  return e
}

/** Gültige IANA-Zeitzone? */
export function zoneGueltig(zone) {
  if (typeof zone !== 'string' || zone.length > 64) return false
  try { eintrag(zone); return true } catch { return false }
}

const TAGE = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }

/** Lokale Teile über Intl: immer richtig, aber teuer (jeder Aufruf formatiert einen Text). */
function teileVonIntl(f, zeitMs) {
  const t = Object.fromEntries(f.formatToParts(new Date(zeitMs)).map(p => [p.type, p.value]))
  const r = { jahr: +t.year, monat: +t.month, tag: +t.day, stunde: +t.hour % 24, minute: +t.minute, sekunde: +t.second, wochentag: TAGE[t.weekday] }
  r.datum = `${t.year}-${t.month}-${t.day}`
  r.minuten = r.stunde * 60 + r.minute
  return r
}
const versatzVon = (l, zeitMs) => Date.UTC(l.jahr, l.monat - 1, l.tag, l.stunde, l.minute, l.sekunde) - Math.floor(zeitMs / 1000) * 1000

// Der Versatz einer Zone ändert sich höchstens ein paar Mal im Jahr. Deshalb fragt lokal() Intl nur an den Grenzen von Blöcken
// aus vier Tagen: Ist der Versatz an beiden Enden gleich, gilt er im ganzen Block; sonst liegt eine Umstellung darin, und Intl
// rechnet jeden Zeitpunkt einzeln. Seit 1970 liegen in keiner Zone zwei Umstellungen so dicht beieinander, dass ein Block beide
// enthält (test/zeit.test.js prüft das an der Zeitzonendatenbank); davor und nach 2100 rechnet immer Intl.
const BLOCK = 4 * TAG
const SCHNELL_BIS = Date.UTC(2100, 0, 1)
function randversatz(e, n) {
  const v = e.raender.get(n)
  return v !== undefined ? v : merken(e.raender, n, versatzVon(teileVonIntl(e.f, n * BLOCK), n * BLOCK), 1024)
}

// Kalendertag zu einer Tageszahl seit 1970 (für alle Zonen gleich)
const kalender = new Map()
function kalendertag(n) {
  const vorhanden = kalender.get(n)
  if (vorhanden) return vorhanden
  const d = new Date(n * TAG)
  return merken(kalender, n, { jahr: d.getUTCFullYear(), monat: d.getUTCMonth() + 1, tag: d.getUTCDate(), wochentag: d.getUTCDay(), datum: d.toISOString().slice(0, 10) }, 4096)
}

/** Lokale Teile eines Zeitpunkts: {jahr, monat, tag, stunde, minute, sekunde, wochentag (0 = Sonntag), datum 'JJJJ-MM-TT', minuten (seit Mitternacht)}. */
export function lokal(zeit, zone) {
  const z = ms(zeit)
  const e = eintrag(zone)
  const n = Math.floor(z / BLOCK)
  const v = z >= BLOCK && z < SCHNELL_BIS ? randversatz(e, n) : null
  if (v === null || v !== randversatz(e, n + 1)) return teileVonIntl(e.f, z)
  const tag = Math.floor((z + v) / TAG)
  const s = Math.floor((z + v - tag * TAG) / 1000)
  const k = kalendertag(tag)
  const stunde = Math.floor(s / 3600)
  const minute = Math.floor(s / 60) % 60
  return { jahr: k.jahr, monat: k.monat, tag: k.tag, stunde, minute, sekunde: s % 60, wochentag: k.wochentag, datum: k.datum, minuten: stunde * 60 + minute }
}

/** Versatz der Zone zu UTC in Millisekunden zum Zeitpunkt. */
const versatz = (zeitMs, zone) => versatzVon(lokal(zeitMs, zone), zeitMs)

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
