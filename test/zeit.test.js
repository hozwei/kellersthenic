// Schnelle Zeitrechnung des Coachs (gemeinsam/coach/zeit.js): lokal() fragt Intl nur an Blockgrenzen. Das Ergebnis muss in jeder
// Zone und zu jeder Zeit dasselbe sein wie die Rechnung über Intl für genau diesen Zeitpunkt.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lokal, lokalZuZeit } from '../gemeinsam/coach/zeit.js'

const TAG = 24 * 3600 * 1000
const zonen = [...Intl.supportedValuesOf('timeZone'), 'UTC', '+05:30', 'europe/berlin']
const formate = new Map()
function ueberIntl(z, zone) {
  if (!formate.has(zone)) formate.set(zone, new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short' }))
  const t = Object.fromEntries(formate.get(zone).formatToParts(new Date(z)).map(p => [p.type, p.value]))
  return {
    jahr: +t.year, monat: +t.month, tag: +t.day, stunde: +t.hour % 24, minute: +t.minute, sekunde: +t.second,
    wochentag: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(t.weekday), datum: `${t.year}-${t.month}-${t.day}`, minuten: (+t.hour % 24) * 60 + +t.minute
  }
}
// Fester Startwert, damit ein Fehler wiederholbar ist
let zufall = 20260101
const naechste = () => { zufall = (zufall * 1103515245 + 12345) % 2147483648; return zufall / 2147483648 }

test('lokal(): in jeder Zone zu zufälligen Zeiten wie Intl', () => {
  for (const zone of zonen) for (let i = 0; i < 60; i++) {
    const z = Math.floor(naechste() * Date.UTC(2050, 0, 1))
    assert.deepEqual(lokal(z, zone), ueberIntl(z, zone), `${zone} ${new Date(z).toISOString()}`)
  }
})

test('lokal(): rund um jede Umstellung, an Blockgrenzen, vor 1970 und nach 2100 wie Intl', () => {
  const vergleichen = (z, zone) => assert.deepEqual(lokal(z, zone), ueberIntl(z, zone), `${zone} ${z}`)
  for (const zone of ['Europe/Berlin', 'America/New_York', 'Australia/Lord_Howe', 'Asia/Kolkata', 'Africa/Casablanca', 'America/Boa_Vista', 'Pacific/Apia', 'UTC']) {
    // Umstellungen suchen: Tage, an denen sich der Versatz zwischen Beginn und Ende ändert
    for (let t = Date.UTC(1995, 0, 1); t < Date.UTC(2030, 0, 1); t += TAG) {
      const v = (z) => { const l = ueberIntl(z, zone); return Date.UTC(l.jahr, l.monat - 1, l.tag, l.stunde, l.minute, l.sekunde) - z }
      if (v(t) === v(t + TAG)) continue
      let a = t, b = t + TAG
      while (b - a > 1000) { const m = Math.floor((a + b) / 2000) * 1000; if (v(m) === v(t)) a = m; else b = m }
      for (const d of [-TAG, -3600000, -1000, -1, 0, 1, 1000, 1800000, 3600000, TAG]) vergleichen(b + d, zone)
    }
    for (let n = 0; n < 8; n++) for (const d of [-1, 0, 1]) vergleichen(n * 4 * TAG + d, zone)
    for (const z of [Date.UTC(1950, 5, 1, 3), Date.UTC(1890, 0, 1), Date.UTC(2099, 11, 31, 23, 59, 59), Date.UTC(2100, 0, 1), Date.UTC(2150, 6, 1), Date.UTC(12000, 0, 1)]) vergleichen(z, zone)
  }
})

test('lokal(): ISO-Text, Date und Zahl gleich; ungültige Zeit und Zone melden weiter einen Fehler', () => {
  const iso = '2026-03-29T00:59:59.999Z'
  for (const z of [iso, new Date(iso), Date.parse(iso)]) assert.deepEqual(lokal(z, 'Europe/Berlin'), ueberIntl(Date.parse(iso), 'Europe/Berlin'))
  assert.throws(() => lokal('kein Datum', 'Europe/Berlin'), RangeError)
  assert.throws(() => lokal(0, 'Nirgendwo/Stadt'), RangeError)
  // Lücke der Umstellung: die spätere Uhrzeit gilt
  assert.equal(new Date(lokalZuZeit('2026-03-29', 'Europe/Berlin', 2, 30)).toISOString(), '2026-03-29T01:30:00.000Z')
  assert.equal(new Date(lokalZuZeit('2026-10-25', 'Europe/Berlin', 12, 0)).toISOString(), '2026-10-25T11:00:00.000Z')
})

test('Zeitzonendatenbank: seit 1970 liegen zwei Umstellungen immer mehr als einen Block (vier Tage) auseinander', { skip: !('Temporal' in globalThis) }, () => {
  const T = /** @type {any} */ (globalThis).Temporal
  for (const zone of Intl.supportedValuesOf('timeZone')) {
    let vor = null
    for (let t = T.Instant.fromEpochMilliseconds(0).toZonedDateTimeISO(zone); (t = t.getTimeZoneTransition('next')) && t.epochMilliseconds < Date.UTC(2100, 0, 1);) {
      if (vor !== null) assert.ok(t.epochMilliseconds - vor > 4 * TAG, `${zone} ${new Date(vor).toISOString()} und ${t.toString()}`)
      vor = t.epochMilliseconds
    }
  }
})
