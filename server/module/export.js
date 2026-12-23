// Export der eigenen Daten (Anforderung A10, Konzept Abschnitt 1): CSV als ZIP mit einer Datei je Tabelle (Semikolon,
// deutsches Zahlenformat, UTF-8 mit BOM, öffnet direkt in Excel) und PDF-Bericht im Kellersthenic-Design (Übersicht,
// Rückblick, Verlaufskurven, Tabellen; Körperdaten nur auf Wunsch). Jede Person für sich, Admins für alle (Protokoll).
// Bibliotheken: pdfkit (PDF, MIT) und fflate (ZIP, MIT; steckt ohnehin in pdfkit). Wahl und Quellen: Konzept Abschnitt 2.
import PDFDocument from 'pdfkit'
import * as fontkit from 'fontkit'
import { zip, strToU8 } from 'fflate'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Fehler } from '../hilfen.js'
import { transaktion } from '../db.js'
import { nacheinander } from '../anmeldeschutz.js'
import { t } from '../sprache.js'
import { ausgabe, MESSGRUPPEN } from './abgleich.js'
import { protokoll } from './sitzung.js'
import { lokal, zoneGueltig } from '../../gemeinsam/coach/zeit.js'
import { aktivesUnterziel } from '../../gemeinsam/coach/unterziel.js'
import { umfang } from '../../gemeinsam/umfang.js'
import { achse, fortschrittWorte, hoehepunktAufloesen, hoehepunktFuer, KURVENFARBEN, messGruppe, messReihen, rueckblickDaten, testReihen, uebungsReihen, zahlDe } from '../../gemeinsam/auswertung.js'

const BEREICHE = ['profil', 'training', 'fortschritt', 'tests', 'ziele', 'eigene']
const DATUM = { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$', format: 'date' }
const ABFRAGE = {
  type: 'object', additionalProperties: false, properties: {
    von: DATUM, bis: DATUM, zone: { type: 'string', maxLength: 64 }, benutzer: { type: 'string', pattern: '^(alle|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$' },
    bereiche: { type: 'string', maxLength: 200, pattern: `^(${BEREICHE.join('|')})(,(${BEREICHE.join('|')}))*$` }, koerperdaten: { enum: ['ja', 'nein'] }
  }
}

/** Tabellen, die CSV und PDF brauchen (nicht Geräteauswahl, Zustand und Entscheidungen des Coachs). */
const TABELLEN_EXPORT = ['profil', 'messwert', 'eigene_uebung', 'vorlage', 'einheit', 'einheit_uebung', 'satz', 'rueckmeldung', 'ziel', 'unterziel', 'sporttag', 'test_ergebnis', 'coach_zustand']
/**
 * Höchstens so viel liest ein Export am Stück (Prüfbericht S3): Zeilen und Byte in Text- und JSON-Feldern (Spalte groesse)
 * über alle Tabellen und Personen, geprüft vor dem Lesen; darüber export.zu_gross. 50.000 Zeilen sind mehrere Jahre
 * Training und brauchen im Speicher rund 60 MB; ein kürzerer Zeitraum hilft, weil Einheiten (mit Übungen, Sätzen und
 * Rückmeldungen), Messwerte und Sporttage schon in der Datenbank nach dem Zeitraum gefiltert werden. Die Byte-Grenze liegt
 * über dem, was die immer ganz gelesenen Tabellen höchstens haben (GRENZEN: 14 MB). seite: Zeilen je Abfrage.
 */
export const EXPORT_GRENZEN = { zeilen: 50_000, byte: 24 * 1024 * 1024, seite: 5000 }

/**
 * Vorfilter des Zeitraums in der Datenbank ab Parameter $n: Einheiten samt Übungen, Sätzen und Rückmeldungen nach dem
 * Beginn der Einheit, Messwerte nach der Messzeit, Sporttage nach dem Datum. Die Zeitpunkte sind um zwei Tage erweitert,
 * damit jede Zeitzone erfasst ist; genau filtern csvDateien und pdfBauen in Ortszeit. Tests (Rückblick „seit dem Start“),
 * Ziele, Vorlagen, eigene Übungen und Profil liest der Export immer ganz.
 */
function vorfilter(tab, zr, n) {
  // Vom Zustand des Coachs nur der Beginn nach einer Pause (Wiedereinstieg im Rückblick, Paket E2), Favoriten und Übungsnotizen
  if (tab === 'coach_zustand') return { bedingung: `AND schluessel ~ '^(abschnitt$|favorit:|notiz:)'`, werte: [] }
  if (!zr) return { bedingung: '', werte: [] }
  const zeit = (spalte) => `AND ($${n}::timestamptz IS NULL OR ${spalte} >= $${n}) AND ($${n + 1}::timestamptz IS NULL OR ${spalte} < $${n + 1})`
  const einheiten = `SELECT e.id FROM einheit e WHERE e.benutzer_id = $1 AND e.geloescht_am IS NULL ${zeit('e.begonnen_am')}`
  const zeiten = { bedingung: '', werte: [zr.ab, zr.bisVor] }
  if (tab === 'einheit') return { ...zeiten, bedingung: zeit('begonnen_am') }
  if (tab === 'einheit_uebung') return { ...zeiten, bedingung: `AND einheit_id IN (${einheiten})` }
  if (tab === 'satz') return { ...zeiten, bedingung: `AND einheit_uebung_id IN (SELECT u.id FROM einheit_uebung u WHERE u.einheit_id IN (${einheiten}))` }
  if (tab === 'rueckmeldung') return { ...zeiten, bedingung: `AND id IN (SELECT u.id FROM einheit_uebung u WHERE u.einheit_id IN (${einheiten}))` }
  if (tab === 'messwert') return { ...zeiten, bedingung: zeit('gemessen_am') }
  if (tab === 'sporttag') return { bedingung: `AND ($${n}::date IS NULL OR datum >= $${n}) AND ($${n + 1}::date IS NULL OR datum <= $${n + 1})`, werte: [zr.von, zr.bis] }
  return { bedingung: '', werte: [] }
}

/** Zählt vor dem Lesen, was ein Export liest (bisher: Menge der Personen davor); zu viel → export.zu_gross. */
async function mengePruefen(db, id, zr, bisher = { zeilen: 0, byte: 0 }) {
  let { zeilen, byte } = bisher
  for (const tab of TABELLEN_EXPORT) {
    const { bedingung, werte } = vorfilter(tab, zr, 2)
    const { rows: [m] } = await db.query(`SELECT count(*)::int AS n, coalesce(sum(groesse), 0)::bigint AS b FROM ${tab}
      WHERE benutzer_id = $1 AND geloescht_am IS NULL ${bedingung}`, [id, ...werte])
    zeilen += m.n
    byte += Number(m.b)
  }
  if (zeilen > EXPORT_GRENZEN.zeilen || byte > EXPORT_GRENZEN.byte) throw new Fehler(400, 'export.zu_gross')
  return { zeilen, byte }
}

/** Zeilen eines Benutzers ohne Grabsteine in der Form der App ({tabelle: [{id, daten}]}), je Tabelle in Teilen gelesen. */
async function zeilenLesen(db, id, zr) {
  const z = {}
  for (const tab of TABELLEN_EXPORT) {
    const { bedingung, werte } = vorfilter(tab, zr, 3)
    z[tab] = []
    for (let nach = '0'; ;) {
      const { rows } = await db.query(`SELECT * FROM ${tab} WHERE benutzer_id = $1 AND geloescht_am IS NULL AND aenderung_nr > $2 ${bedingung}
        ORDER BY aenderung_nr LIMIT ${EXPORT_GRENZEN.seite}`, [id, nach, ...werte])
      for (const r of rows) { const a = ausgabe(tab, r); z[tab].push({ id: a.id, daten: a.daten }) }
      if (rows.length < EXPORT_GRENZEN.seite) break
      nach = rows.at(-1).aenderung_nr
    }
  }
  return z
}

/**
 * Liest für einen Export in einer Transaktion mit einem Stand (REPEATABLE READ, nur lesen): erst die Menge aller Personen
 * prüfen, dann je Person lesen und an fn geben (so sind die Zeilen einer Person frei, bevor die nächste kommt).
 */
function exportLesen(pool, personen, zr, fn) {
  return transaktion(pool, async (c) => {
    await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY')
    let menge
    for (const b of personen) menge = await mengePruefen(c, b.id, zr, menge)
    for (const b of personen) fn(b, await zeilenLesen(c, b.id, zr))
  })
}

// ---------- CSV ----------

/** Zelle: Zahlen deutsch, Zeiten in Ortszeit, Listen mit Komma. Texte, die mit = + - @ oder Steuerzeichen beginnen, bekommen
 * ein ' vorangestellt (OWASP „CSV Injection“), damit Tabellenprogramme sie nicht als Formel ausführen. */
function zelle(v) {
  if (v === null || v === undefined) return ''
  if (typeof v === 'number') return zahlDe(v)
  if (typeof v === 'boolean') return t(v ? 'export.ja' : 'export.nein')
  let s = Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? Object.entries(v).map(([k, x]) => `${k}=${Array.isArray(x) ? x.join('+') : x}`).join(', ') : String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s
  return /[;"\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}
function csv(kopf, zeilen) {
  const text = [kopf.map(k => zelle(t('export.spalte.' + k))).join(';'), ...zeilen.map(z => z.map(zelle).join(';'))].join('\r\n') + '\r\n'
  return strToU8('\uFEFF' + text)
}

function zeitText(iso, zone) {
  if (!iso) return null
  const l = lokal(iso, zone)
  const [j, m, d] = l.datum.split('-')
  return `${d}.${m}.${j} ${String(l.stunde).padStart(2, '0')}:${String(l.minute).padStart(2, '0')}`
}
const tagText = (tag) => { if (!tag) return null; const [j, m, d] = tag.split('-'); return `${d}.${m}.${j}` }

/** Dateien der gewählten Bereiche für einen Zeitraum. */
/** Eingetragene Sätze je Übung der Einheit. */
function jeUebung(satz) {
  const m = new Map()
  for (const s of satz) { const l = m.get(s.daten.einheit_uebung_id); if (l) l.push(s.daten); else m.set(s.daten.einheit_uebung_id, [s.daten]) }
  return m
}

/** Favoriten und Notizen je Übung aus coach_zustand: Kennung → {favorit, notiz}. */
function vorlieben(zeilen) {
  const m = new Map()
  for (const { daten: { schluessel, daten } } of zeilen || []) {
    const [art, id] = schluessel.split(/:(.*)/)
    if (art === 'favorit' ? !daten?.ab || daten.aus : art !== 'notiz' || !daten?.text) continue
    m.set(id, { ...m.get(id), ...(art === 'notiz' ? { notiz: daten.text } : { favorit: true }) })
  }
  return m
}

/** namen: Kennung → Name der Katalog-Übungen (für Favoriten und Notizen ohne Training). */
export function csvDateien(z, { bereiche, von, bis, zone, namen = new Map() }) {
  const tag = (iso) => lokal(iso, zone).datum
  const im = (iso) => (!von || tag(iso) >= von) && (!bis || tag(iso) <= bis)
  const imTag = (d) => (!von || d >= von) && (!bis || d <= bis)
  const f = {}
  const einheiten = z.einheit.filter(e => im(e.daten.begonnen_am))
  const eMap = new Map(einheiten.map(e => [e.id, e.daten]))
  // Reihenfolge wie im Training: Beginn der Einheit, Übung, Satz (gelesen wird nach der letzten Änderung)
  const nach = (...k) => (a, b) => { const x = k.map(f => f(a)), y = k.map(f => f(b)); for (let i = 0; i < k.length; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1; return 0 }
  const beginn = (u) => eMap.get(u.daten.einheit_id).begonnen_am
  const uebungen = z.einheit_uebung.filter(u => eMap.has(u.daten.einheit_id)).sort(nach(beginn, u => u.daten.einheit_id, u => u.daten.reihenfolge))
  const platz = new Map(uebungen.map((u, i) => [u.id, i]))
  const uMap = new Map(uebungen.map(u => [u.id, u.daten]))
  const rm = new Map(z.rueckmeldung.map(r => [r.id, r.daten.wert])), saetzeJe = jeUebung(z.satz)
  if (bereiche.includes('profil')) {
    const p = z.profil[0]?.daten || {}
    f['profil.csv'] = csv(['geburtsjahr', 'groesse_cm', 'erfahrung', 'bouldern', 'einschraenkungen', 'beschwerden', 'auflagen', 'notiz', 'messwerte', 'hoehepunkte'],
      z.profil.length ? [[p.geburtsjahr, p.groesse_cm, p.erfahrung ? t('export.erfahrung.' + p.erfahrung) : null, p.bouldern, p.einschraenkungen, p.beschwerden, p.auflagen, p.notiz,
        MESSGRUPPEN.filter(g => (p.messwerte || []).includes(g)).map(g => t('export.messgruppe.' + g)), Object.entries(p.hoehepunkte || {}).sort().map(([j, h]) => `${j}: ${h.text || t('export.hoehepunkt_art.' + h.art)}`).join(' | ')]] : [])
    // Alle eigenen Messwerte, auch ausgeblendete (Spalte) und solche ausgeschalteter Gruppen: der Export gehört der Person.
    f['messwerte.csv'] = csv(['gemessen_am', 'art', 'wert', 'einheit', 'stelle', 'seite', 'bedingung', 'ausgeblendet', 'notiz'],
      z.messwert.filter(m => im(m.daten.gemessen_am)).sort((a, b) => (a.daten.gemessen_am < b.daten.gemessen_am ? -1 : 1))
        .map(({ daten: m }) => [zeitText(m.gemessen_am, zone), t('export.messart.' + m.art), m.wert, m.einheit, m.stelle, m.seite ? t('export.seite.' + m.seite) : null, m.bedingung, !!m.ausgeblendet, m.notiz]))
  }
  if (bereiche.includes('training')) {
    f['einheiten.csv'] = csv(['einheit_id', 'begonnen_am', 'beendet_am', 'name', 'quelle', 'vorlage_version', 'ort', 'katalogstand', 'notiz'],
      einheiten.sort((a, b) => (a.daten.begonnen_am < b.daten.begonnen_am ? -1 : 1)).map(({ id, daten: e }) =>
        [id, zeitText(e.begonnen_am, zone), zeitText(e.beendet_am, zone), e.name, t('export.quelle.' + e.quelle), e.vorlage_version ?? null, e.ort_id, e.katalogstand, e.notiz]))
    // Geleisteter Umfang je Übung nach derselben Regel wie Verlauf und Kurven (gemeinsam/umfang.js)
    f['uebungen.csv'] = csv(['uebung_eintrag_id', 'einheit_id', 'begonnen_am', 'reihenfolge', 'name', 'uebung_quelle', 'uebung_id', 'soll', 'rueckmeldung', 'ausgelassen', 'notiz', 'saetze', 'wiederholungen', 'dauer_s', 'last_kg', 'umfang'],
      uebungen.map(({ id, daten: u }) => {
        const m = umfang(u.soll, saetzeJe.get(id), rm.get(id))
        return [id, u.einheit_id, zeitText(eMap.get(u.einheit_id).begonnen_am, zone), u.reihenfolge, u.name, t('export.uebung_quelle.' + u.uebung_quelle),
          u.uebung_id, u.soll, rm.has(id) ? t('export.rm.' + rm.get(id)) : null, !!u.heute?.ausgelassen, u.notiz,
          m?.saetze ?? null, m?.wdh ?? null, m?.dauer_s ?? null, m?.last ?? null, m ? t('export.umfang.' + m.quelle) : null]
      }))
    f['saetze.csv'] = csv(['uebung_eintrag_id', 'uebung', 'nr', 'seite', 'wiederholungen', 'last_kg', 'dauer_s', 'strecke_m', 'erledigt_am'],
      z.satz.filter(s => uMap.has(s.daten.einheit_uebung_id)).sort(nach(s => platz.get(s.daten.einheit_uebung_id), s => s.daten.nr, s => s.daten.seite ?? '')).map(({ daten: s }) =>
        [s.einheit_uebung_id, uMap.get(s.einheit_uebung_id).name, s.nr, s.seite ? t('export.seite.' + s.seite) : null, s.wiederholungen, s.last_kg, s.dauer_s, s.strecke_m, zeitText(s.erledigt_am, zone)]))
    const eigen = new Map(z.eigene_uebung.map(e => [e.id, e.daten.name]))
    f['favoriten_notizen.csv'] = csv(['uebung_id', 'name', 'favorit', 'notiz'], [...vorlieben(z.coach_zustand)].sort().map(([id, v]) => [id, namen.get(id) ?? eigen.get(id) ?? null, !!v.favorit, v.notiz ?? null]))
    const zielName = new Map(z.ziel.map(({ id, daten: x }) => [id, x.text || t('export.zielart.' + x.art)]))
    f['vorlagen.csv'] = csv(['name', 'art', 'fassung', 'ziel', 'entwurf', 'uebungen', 'notiz'],
      z.vorlage.map(({ daten: v }) => [v.name, v.art, v.fassung ?? 1, v.ziel_id ? zielName.get(v.ziel_id) ?? null : null, v.entwurf, v.bloecke.filter(b => b.art === 'uebung').map(b => b.name), v.notiz]))
  }
  if (bereiche.includes('fortschritt')) {
    f['fortschritt.csv'] = csv(['uebung', 'uebung_quelle', 'uebung_id', 'termine', 'erster_tag', 'erste_wdh', 'erste_last', 'letzter_tag', 'letzte_wdh', 'letzte_last', 'zu_einfach', 'zu_schwer', 'erste_dauer_s', 'letzte_dauer_s'],
      uebungsReihen(z, { zone, von, bis }).map(r => {
        const a = r.punkte[0], b = r.punkte.at(-1)
        return [r.name, t('export.uebung_quelle.' + r.quelle), r.uebung_id, r.punkte.length, tagText(a.tag), a.wdh, a.last_max, tagText(b.tag), b.wdh, b.last_max,
          r.punkte.filter(p => p.antwort === 'zu_einfach').length, r.punkte.filter(p => p.antwort === 'zu_schwer').length, a.dauer_s, b.dauer_s]
      }))
  }
  if (bereiche.includes('tests')) {
    f['tests.csv'] = csv(['gemessen_am', 'test', 'seite', 'wert', 'einheit', 'status', 'bedingungen', 'notiz'],
      z.test_ergebnis.filter(x => im(x.daten.gemessen_am)).sort((a, b) => (a.daten.gemessen_am < b.daten.gemessen_am ? -1 : 1)).map(({ daten: x }) =>
        [zeitText(x.gemessen_am, zone), t('export.test.' + x.test.replace(/^zusatz_.*/, 'zusatz'), { karte: x.test.slice(7) }), x.seite ? t('export.seite.' + x.seite) : null, x.wert, x.einheit,
          t('export.teststatus.' + x.status), x.bedingungen, x.notiz]))
  }
  if (bereiche.includes('ziele')) {
    // Paket E1 (0012): Ausgangswert, Erfolge (Datum, Kriterium, Ausgangswert) und Beginn von „Andere Vorbereitung“; 0015: Zielübung
    const aktiv = aktivesUnterziel(z.unterziel.map(x => ({ id: x.id, ...x.daten })))?.id
    f['ziele.csv'] = csv(['art', 'text', 'beobachtung', 'fokus', 'rang', 'aktiv', 'abschluss', 'ausgangswert', 'erfolge', 'vorbereitung_ab', 'uebung_id', 'uebung'],
      z.ziel.map(({ daten: x }) => [t('export.zielart.' + x.art), x.text, x.beobachtung, x.fokus, x.rang, x.aktiv, zeitText(x.abschluss, zone), x.ausgangswert ?? null,
        (x.erfolge || []).map(e => [zeitText(e.am, zone), e.kriterium, e.ausgangswert].filter(Boolean).join(' – ')).join(' | ') || null, zeitText(x.vorbereitung_ab ?? null, zone), x.uebung_id ?? null, x.uebung_id ? namen.get(x.uebung_id) ?? null : null]))
    f['unterziele.csv'] = csv(['rang', 'name', 'wiederholungen', 'dauer_s', 'last_kg', 'aktiv', 'geschafft_am', 'uebung_id'],
      [...z.unterziel].sort((a, b) => a.daten.rang - b.daten.rang).map(({ id, daten: x }) => [x.rang, x.name, x.wiederholungen, x.dauer_s, x.last_kg, id === aktiv, zeitText(x.geschafft_am, zone), x.uebung_id]))
    f['sporttage.csv'] = csv(['datum', 'art', 'name', 'beginn', 'ende', 'status', 'intensitaet', 'notiz', 'bereiche'],
      z.sporttag.filter(s => imTag(s.daten.datum)).sort((a, b) => (a.daten.datum < b.daten.datum ? -1 : 1)).map(({ daten: s }) =>
        [tagText(s.datum), s.art, s.name, zeitText(s.beginn, zone), zeitText(s.ende, zone), s.status, s.intensitaet, s.notiz, s.bereiche || []]))
  }
  if (bereiche.includes('eigene')) {
    f['eigene_uebungen.csv'] = csv(['uebung_id', 'name', 'status', 'muskeln_primaer', 'muskeln_sekundaer', 'funktionen', 'orte', 'art', 'stufe', 'start', 'phasen', 'begruendung', 'sprache'],
      z.eigene_uebung.map(({ id, daten: e }) => [id, e.name, t('export.status.' + e.status), e.muskeln_primaer, e.muskeln_sekundaer, e.funktionen, e.orte, e.daten.art, e.daten.level,
        e.daten.start, (e.daten.phasen || []).map(p => `${p.nr}. ${p.phase}${p.bewegung ? ': ' + p.bewegung : ''}${p.atmung ? ' (' + p.atmung + ')' : ''}`).join(' | '), e.begruendung, e.daten.sprache || 'de']))
  }
  return f
}

// ---------- PDF ----------

const SCHRIFT = fileURLToPath(new URL('../../web/schrift/Manrope.woff2', import.meta.url))
let schriftDaten = null
const INDIGO = '#190C41', LILA = '#B694FF', GRUND = '#F2F1F7', TEXT = '#1F1B2E', LEISE = '#5B5670', LINIE = '#D9D6E5'

/**
 * Manrope ist eine variable Schrift; pdfkit bettet sonst nur die Grundform (ExtraLight) ein. fontkit liefert die benannten
 * Varianten; damit pdfkit sie nicht für dieselbe Schrift hält (Vergleich über die Prüfsumme im Kopf), bekommt jede Variante
 * eine eigene Kennung. Ein Test prüft, dass Regular und Bold eingebettet sind.
 */
function schriften(doc) {
  schriftDaten ??= readFileSync(SCHRIFT)
  let n = 0
  for (const [name, variante] of [['normal', 'Regular'], ['fett', 'Bold']]) {
    const f = /** @type {any} */ (fontkit.create(schriftDaten)).getVariation(variante)
    f.head // Kopf einlesen, dann die Kennung setzen
    f._tables.head = { ...f._tables.head, checkSumAdjustment: ++n }
    doc.registerFont(name, f)
  }
}

/** Liniendiagramm einer Reihe (oder zweier mit Legende) auf weißem Grund: Achsen, Haarlinien, 2-pt-Linie, Punkte mit Ring. */
function kurve(doc, { x, y, b, h, titel, einheit, reihen, zone }) {
  const lokalTag = (ms) => lokal(ms, zone).datum
  doc.font('fett').fontSize(9.5).fillColor(TEXT).text(titel + (einheit ? ' (' + einheit + ')' : ''), x, y, { width: reihen.length > 1 ? b - 90 : b, lineBreak: false, ellipsis: true })
  const top = y + 16, links = x + 30, breit = b - 36, hoch = h - 34
  const alle = reihen.flatMap(r => r.punkte)
  if (!alle.length) return
  const zeiten = alle.map(p => new Date(p.zeit).getTime())
  const t0 = Math.min(...zeiten), t1 = Math.max(...zeiten)
  const ax = achse(Math.min(...alle.map(p => p.wert)), Math.max(...alle.map(p => p.wert)), 3)
  const px = (z) => links + (t1 === t0 ? breit / 2 : ((new Date(z).getTime() - t0) / (t1 - t0)) * breit)
  const py = (v) => top + hoch - ((v - ax.min) / (ax.max - ax.min)) * hoch
  doc.lineWidth(0.5).strokeColor(LINIE)
  doc.font('normal').fontSize(7).fillColor(LEISE)
  for (const w of ax.werte) {
    doc.moveTo(links, py(w)).lineTo(links + breit, py(w)).stroke()
    doc.text(zahlDe(w), x, py(w) - 3.5, { width: 26, align: 'right', lineBreak: false })
  }
  doc.text(tagText(lokalTag(t0)), links, top + hoch + 4, { lineBreak: false })
  if (t1 !== t0) doc.text(tagText(lokalTag(t1)), links + breit - 60, top + hoch + 4, { width: 60, align: 'right', lineBreak: false })
  reihen.forEach((r, i) => {
    const farbe = KURVENFARBEN[i] || KURVENFARBEN[0]
    doc.lineWidth(1.5).strokeColor(farbe).lineJoin('round').lineCap('round')
    r.punkte.forEach((p, j) => (j ? doc.lineTo(px(p.zeit), py(p.wert)) : doc.moveTo(px(p.zeit), py(p.wert))))
    if (r.punkte.length > 1) doc.stroke()
    for (const p of r.punkte) doc.circle(px(p.zeit), py(p.wert), 2.6).lineWidth(1).fillAndStroke(farbe, '#FFFFFF')
    const l = r.punkte.at(-1)
    doc.font('normal').fontSize(7).fillColor(TEXT).text(zahlDe(l.wert), Math.min(px(l.zeit) + 4, links + breit - 20), py(l.wert) - 10, { lineBreak: false })
  })
  if (reihen.length > 1) {
    let lx = x + b - 4
    for (let i = reihen.length - 1; i >= 0; i--) {
      const text = reihen[i].name
      const w = doc.font('normal').fontSize(7).widthOfString(text)
      lx -= w + 14
      doc.circle(lx + 3, y + 4, 2.6).fill(KURVENFARBEN[i])
      doc.fillColor(TEXT).text(text, lx + 8, y + 0.5, { lineBreak: false })
    }
  }
}

/** Gibt den Event-Loop in langen Schleifen etwa alle 25 ms frei, damit andere Anfragen weiterlaufen. */
const freigeben = () => { let seit = performance.now(); return async () => { if (performance.now() - seit > 25) { await new Promise(r => setImmediate(r)); seit = performance.now() } } }
/** Einfache Tabelle mit Kopf, Seitenumbruch und wiederholtem Kopf. spalten: [[Kopf, Breite, rechts?]] */
async function tabelle(doc, spalten, zeilen) {
  const luft = freigeben()
  const x0 = doc.page.margins.left
  const kopf = () => {
    let x = x0
    const y = doc.y
    doc.font('fett').fontSize(8).fillColor(LEISE)
    for (const [k, w, r] of spalten) { doc.text(k, x, y, { width: w - 4, align: r ? 'right' : 'left', lineBreak: false }); x += w }
    doc.y = y + 10
    doc.moveDown(0.3)
    doc.lineWidth(0.5).strokeColor(LINIE).moveTo(x0, doc.y).lineTo(x0 + spalten.reduce((a, s) => a + s[1], 0), doc.y).stroke()
    doc.moveDown(0.25)
  }
  kopf()
  doc.font('normal').fontSize(8.5).fillColor(TEXT)
  for (const z of zeilen) {
    await luft()
    const hoehe = Math.max(...z.map((v, i) => doc.heightOfString(String(v ?? ''), { width: spalten[i][1] - 4 })))
    if (doc.y + hoehe > doc.page.height - doc.page.margins.bottom - 10) { doc.addPage(); kopf(); doc.font('normal').fontSize(8.5).fillColor(TEXT) }
    const y = doc.y
    let x = x0
    z.forEach((v, i) => { doc.text(String(v ?? ''), x, y, { width: spalten[i][1] - 4, align: spalten[i][2] ? 'right' : 'left' }); x += spalten[i][1] })
    doc.y = y + hoehe + 3
  }
  doc.x = x0
}

function abschnitt(doc, titel) {
  if (doc.y > doc.page.height - 160) doc.addPage()
  doc.moveDown(0.8)
  doc.font('fett').fontSize(13).fillColor(INDIGO).text(titel, doc.page.margins.left)
  doc.moveDown(0.3)
}

/** PDF-Bericht als Buffer. */
export async function pdfBauen(z, { name, von, bis, zone, koerperdaten, bereiche = BEREICHE, katalog = null }) {
  const hat = (b) => bereiche.includes(b)
  const koerper = koerperdaten && hat('profil')
  const doc = new PDFDocument({ size: 'A4', margins: { top: 50, bottom: 50, left: 50, right: 50 }, bufferPages: true,
    info: { Title: t('export.pdf.titel'), Author: name, Creator: 'Kellersthenic' }, lang: 'de-DE' })
  const teile = []
  doc.on('data', (b) => teile.push(b))
  const fertig = new Promise((ok, f) => { doc.on('end', () => ok(Buffer.concat(teile))); doc.on('error', f) })
  schriften(doc)
  const breite = doc.page.width - 100
  const heute = lokal(new Date().toISOString(), zone).datum
  const luft = freigeben()
  // Kopf: Band in Indigo mit Lila-Akzent
  doc.rect(0, 0, doc.page.width, 92).fill(INDIGO)
  doc.rect(0, 92, doc.page.width, 4).fill(LILA)
  doc.font('fett').fontSize(20).fillColor('#FFFFFF').text(t('export.pdf.titel'), 50, 30)
  doc.font('normal').fontSize(10).fillColor('#E4DDFB').text(t('export.pdf.unterzeile', {
    name, von: von ? tagText(von) : t('export.pdf.anfang'), bis: tagText(bis || heute), heute: tagText(heute) }), 50, 58)
  doc.y = 116
  // Einheiten liest der Export nur ab dem Zeitraum (vorfilter): ein Wiedereinstieg nach einer früheren Pause bleibt offen.
  const r = rueckblickDaten(z, { zone, von, bis, vollstaendig: !von, katalog })
  // Übersicht als Kacheln; ohne Boulderbezug keine Boulderkachel (07_Jahresrueckblick)
  const kacheln = [['einheiten', r.einheiten], ['trainingstage', r.trainingstage], ['uebungen', r.uebungen_bestaetigt], ['saetze', r.saetze], ['bouldertage', r.bouldertage]]
    .filter(([k]) => k !== 'bouldertage' || r.boulderbezug)
  const kb = (breite - (kacheln.length - 1) * 8) / kacheln.length
  const ky = doc.y
  if (hat('training')) kacheln.forEach(([k, v], i) => {
    const x = 50 + i * (kb + 8)
    doc.roundedRect(x, ky, kb, 52, 6).fill(GRUND)
    doc.font('fett').fontSize(18).fillColor(INDIGO).text(String(v), x + 8, ky + 8, { width: kb - 16, lineBreak: false })
    doc.font('normal').fontSize(7.5).fillColor(LEISE).text(t('export.pdf.kachel.' + k), x + 8, ky + 34, { width: kb - 16, lineBreak: false })
  })
  doc.y = hat('training') ? ky + 64 : ky
  doc.x = 50
  // Rückblick (07_Jahresrueckblick); jeder Teil nur, wenn sein Bereich gewählt ist
  if (hat('training') || hat('ziele') || hat('tests')) abschnitt(doc, t('export.pdf.rueckblick'))
  const einheitText = (f) => (f.mass === 'wdh' ? t('export.fortschritt.wdh') : 's')
  /** Fortschritt in Worten mit Werten und Daten (07_Jahresrueckblick), wie in der App. */
  const fortschrittZeile = (f) => {
    const w = fortschrittWorte(f)
    const s = fortschrittWorte(f, 'seit_start')
    const teile = [w && t('export.fortschritt.mit_werten', { text: t('export.fortschritt.' + w.schluessel, w.werte), a: zahlDe(f.erster.wert), am_a: tagText(f.erster.tag), b: zahlDe(f.letzter.wert), am_b: tagText(f.letzter.tag), einheit: einheitText(f) }),
      s && t('export.fortschritt.seit_start', { text: t('export.fortschritt.' + s.schluessel, s.werte), am: tagText(f.start.tag), a: zahlDe(f.start.wert), einheit: einheitText(f) })].filter(Boolean)
    return teile.length ? t('export.fortschritt.zeile', { name: f.name, text: teile.join('; '),
      bedingung: t('export.fortschritt.' + (f.last_kg !== null ? 'mit_last' : 'ohne_last') + (f.saetze === 1 ? '_eins' : ''), { kg: zahlDe(f.last_kg), saetze: f.saetze }) }) : null
  }
  // Höhepunkt: Text bei jeder Anzeige aus dem aktuellen Stand; ohne Bezug (korrigiert, gelöscht) entfällt er
  const hp = hoehepunktFuer(z, { von, bis, heute })
  const hpa = hoehepunktAufloesen(hp, r)
  const hpText = !hpa ? null : hpa.art === 'eigener' ? hpa.text : hpa.art === 'ziel' ? t('export.fortschritt.ziel_erreicht', { ziel: hpa.ziel.text || t('export.zielart.' + hpa.ziel.art), am: tagText(lokal(hpa.ziel.am, zone).datum) })
    : hpa.art === 'test' ? `${testTitel(hpa.test)}: ${testWert(hpa.test, hpa.test.erster.wert)} → ${testWert(hpa.test, hpa.test.letzter.wert)}`
      : hpa.art === 'uebung' ? fortschrittZeile(hpa.fortschritt) : t('export.fortschritt.wiedereinstieg', { am: tagText(hpa.wiedereinstieg.tag) })
  if (hpText && (hat('training') || hat('ziele') || hat('tests'))) {
    doc.font('fett').fontSize(10).fillColor(INDIGO).text(t('export.fortschritt.hoehepunkt', { jahr: hp.jahr }))
    doc.font('normal').fontSize(9.5).fillColor(TEXT).text(hpText)
    doc.moveDown(0.5)
  }
  if (hat('ziele')) {
    doc.font('fett').fontSize(10).fillColor(TEXT).text(t('export.pdf.gelungen'))
    doc.font('normal').fontSize(9.5).fillColor(TEXT)
    if (r.erreichte_ziele.length) for (const g of r.erreichte_ziele) { await luft(); doc.text('• ' + t('export.pdf.ziel_erreicht', { ziel: g.text || t('export.zielart.' + g.art), am: tagText(lokal(g.am, zone).datum) })) }
    else doc.fillColor(LEISE).text(t('export.pdf.kein_ziel'))
    doc.moveDown(0.5)
  }
  // Fortschritt in Worten (07_Jahresrueckblick, „Was besser geworden ist“): bestätigte, vergleichbare Termine derselben Übung
  if ((hat('training') || hat('fortschritt')) && r.fortschritt.length) {
    doc.font('fett').fontSize(10).fillColor(TEXT).text(t('export.fortschritt.besser'), 50)
    doc.font('normal').fontSize(9.5).fillColor(TEXT)
    for (const f of r.fortschritt.slice(0, 12)) { const x = fortschrittZeile(f); if (x) doc.text('• ' + x) }
    doc.moveDown(0.5)
  }
  if (hat('tests')) doc.font('fett').fontSize(10).fillColor(TEXT).text(t('export.pdf.veraendert'))
  if (hat('tests') && r.tests.length) {
    doc.moveDown(0.2)
    await tabelle(doc, [[t('export.spalte.test'), 150], [t('export.pdf.erster'), 90, true], [t('export.pdf.letzter'), 90, true], [t('export.pdf.veraenderung'), 80, true], [t('export.pdf.seit_start'), 85, true]],
      r.tests.map(x => {
        const e = testEinheit(x)
        const w = (p) => (p ? `${testWert(x, p.wert)} (${tagText(p.tag)})` : '–')
        const d = (v) => (v === null ? '–' : (v > 0 ? '+' : '') + zahlDe(v) + e)
        return [testTitel(x), w(x.erster), w(x.letzter), d(x.veraenderung), d(x.seit_start)]
      }))
  } else if (hat('tests')) doc.font('normal').fontSize(9.5).fillColor(LEISE).text(t('export.pdf.keine_tests'))
  doc.moveDown(0.5)
  if (hat('training')) {
    doc.font('fett').fontSize(10).fillColor(TEXT).text(t('export.pdf.drangeblieben'), 50)
    doc.font('normal').fontSize(9.5).text(t('export.pdf.drangeblieben_text', { tage: r.trainingstage, einheiten: r.einheiten, uebungen: r.uebungen_bestaetigt,
      erledigt: r.rueckmeldungen.erledigt, zu_einfach: r.rueckmeldungen.zu_einfach, zu_schwer: r.rueckmeldungen.zu_schwer }))
    if (r.wiedereinstieg) doc.text(t('export.fortschritt.wiedereinstieg', { am: tagText(r.wiedereinstieg.tag) }))
    doc.moveDown(0.5)
  }
  if (hat('ziele')) {
    doc.font('fett').fontSize(10).fillColor(TEXT).text(t('export.pdf.weiter'), 50)
    doc.font('normal').fontSize(9.5)
    if (r.aktive_ziele.length) for (const g of r.aktive_ziele) doc.text([`${g.rang}. ${g.text || t('export.zielart.' + g.art)}`, g.kriterium && t('export.fortschritt.kriterium', { k: g.kriterium }), g.ausgangswert && t('export.fortschritt.ausgang_ziel', { w: g.ausgangswert }),
      g.stand ? t('export.fortschritt.stand', { am: tagText(g.stand.am) }) : t('export.fortschritt.stand_offen')].filter(Boolean).join(' · '))
    else doc.fillColor(LEISE).text(t('export.pdf.keine_ziele'))
  }
  // Verlaufskurven: Tests (beide Seiten in einer Kurve), Wiederholungen der häufigsten Übungen, Körperdaten nur auf Wunsch
  const kurven = []
  const tests = testReihen(z, { zone, von, bis })
  const jeTest = new Map()
  // Eine Kurve je Aufgabe, Variante und Einheit; verschiedene Varianten nie in einer Kurve (Review F, Befund 2)
  for (const x of tests) { const k = [x.test, JSON.stringify(x.merkmale || []), x.einheit || ''].join('|'); if (!jeTest.has(k)) jeTest.set(k, []); jeTest.get(k).push(x) }
  if (hat('tests')) for (const liste of jeTest.values()) if (liste.some(x => x.punkte.length > 1)) kurven.push({ titel: testTitel({ ...liste[0], seite: null }), einheit: testEinheit(liste[0]).trim(), reihen: liste.slice(0, 2).map(x => ({ name: x.seite ? t('export.seite.' + x.seite) : testName(x.test), punkte: x.punkte })) })
  for (const u of (hat('training') || hat('fortschritt') ? uebungsReihen(z, { zone, von, bis }) : []).filter(u => u.punkte.length > 1).slice(0, 6)) {
    // Wiederholungen und Sekunden nie in einer Kurve; zählt der Katalog die Übung seitdem anders, gibt es beide.
    const wdh = u.punkte.filter(p => p.wdh !== null), zeit = u.punkte.filter(p => p.wdh === null && p.dauer_s !== null)
    for (const reihe of [{ einheit: t('export.pdf.wdh'), punkte: wdh.map(p => ({ zeit: p.zeit, wert: p.wdh })) }, { einheit: 's', punkte: zeit.map(p => ({ zeit: p.zeit, wert: p.dauer_s })) }]) if (reihe.punkte.length > 1) kurven.push({ titel: t('export.pdf.kurve_uebung', { name: u.name }), einheit: reihe.einheit, reihen: [{ name: u.name, punkte: reihe.punkte }] })
  }
  // Körperdaten nur auf Wunsch, nur eingeschaltete Gruppen, ohne ausgeblendete Werte, je Messstelle und Seite (07_Entwicklung §4)
  const gruppen = z.profil[0]?.daten?.messwerte || []
  const messName = (m) => [t('export.messart.' + m.art), m.stelle, m.seite ? t('export.seite.' + m.seite) : null].filter(Boolean).join(' · ')
  if (koerper) for (const m of messReihen(z, { zone, von, bis, gruppen, vollstaendig: !von }).filter(m => m.punkte.length > 1)) kurven.push({ titel: messName(m), einheit: m.einheit, reihen: [{ name: messName(m), punkte: m.punkte }] })
  if (hat('training') || hat('fortschritt') || hat('tests') || koerper) abschnitt(doc, t('export.pdf.kurven'))
  if (!kurven.length && (hat('training') || hat('fortschritt') || hat('tests') || koerper)) doc.font('normal').fontSize(9.5).fillColor(LEISE).text(t('export.pdf.keine_kurven'))
  const kb2 = (breite - 16) / 2, kh = 130
  for (let i = 0; i < kurven.length; i += 2) {
    await luft()
    if (doc.y + kh > doc.page.height - 50) doc.addPage()
    const y = doc.y
    kurve(doc, { x: 50, y, b: kb2, h: kh, zone, ...kurven[i] })
    if (kurven[i + 1]) kurve(doc, { x: 50 + kb2 + 16, y, b: kb2, h: kh, zone, ...kurven[i + 1] })
    doc.y = y + kh + 10
  }
  // Tabellen
  if (hat('training')) abschnitt(doc, t('export.pdf.verlauf'))
  const einheiten = z.einheit.filter(e => { const d = lokal(e.daten.begonnen_am, zone).datum; return (!von || d >= von) && (!bis || d <= bis) })
    .sort((a, b) => (a.daten.begonnen_am < b.daten.begonnen_am ? 1 : -1))
  if (hat('training') && !einheiten.length) doc.font('normal').fontSize(9.5).fillColor(LEISE).text(t('export.pdf.kein_verlauf'))
  else if (hat('training')) {
    const uIds = new Map()
    for (const u of z.einheit_uebung) { const l = uIds.get(u.daten.einheit_id); if (l) l.push(u.id); else uIds.set(u.daten.einheit_id, [u.id]) }
    const saetzeJe = jeUebung(z.satz), rm = new Map(z.rueckmeldung.map(r => [r.id, r.daten.wert]))
    const satzZahl = new Map(z.einheit_uebung.map(u => [u.id, umfang(u.daten.soll, saetzeJe.get(u.id), rm.get(u.id))?.saetze || 0]))
    await tabelle(doc, [[t('export.spalte.begonnen_am'), 95], [t('export.spalte.name'), 200], [t('export.spalte.quelle'), 80], [t('export.pdf.uebungen'), 60, true], [t('export.pdf.saetze'), 60, true]],
      einheiten.map(e => [zeitText(e.daten.begonnen_am, zone), e.daten.name || t('export.pdf.frei'), t('export.quelle.' + e.daten.quelle),
        (uIds.get(e.id) || []).length, (uIds.get(e.id) || []).reduce((a, id) => a + (satzZahl.get(id) || 0), 0)]))
  }
  const reihen = uebungsReihen(z, { zone, von, bis })
  if (reihen.length && hat('fortschritt')) {
    abschnitt(doc, t('export.pdf.fortschritt'))
    const menge = (p) => [p.wdh !== null ? zahlDe(p.wdh) + ' ' + t('export.pdf.wdh') : null, p.dauer_s !== null ? zahlDe(p.dauer_s) + ' s' : null, p.last_max !== null ? zahlDe(p.last_max) + ' kg' : null].filter(Boolean).join(' · ') || '–'
    await tabelle(doc, [[t('export.spalte.uebung'), 175], [t('export.spalte.termine'), 50, true], [t('export.pdf.erster'), 135], [t('export.pdf.letzter'), 135]],
      reihen.map(u => [u.name, u.punkte.length, tagText(u.punkte[0].tag) + ': ' + menge(u.punkte[0]), u.punkte.length > 1 ? tagText(u.punkte.at(-1).tag) + ': ' + menge(u.punkte.at(-1)) : '–']))
  }
  if (hat('eigene') && z.eigene_uebung.length) {
    abschnitt(doc, t('export.pdf.eigene'))
    await tabelle(doc, [[t('export.spalte.name'), 150], [t('export.spalte.status'), 70], [t('export.spalte.muskeln_primaer'), 115], [t('export.spalte.phasen'), 160]],
      z.eigene_uebung.map(({ daten: e }) => [e.name, t('export.status.' + e.status), e.muskeln_primaer.join(', '),
        (e.daten.phasen || []).map(p => `${p.nr}. ${p.phase}${p.atmung ? ' (' + p.atmung + ')' : ''}`).join('\n') || '–']))
  }
  if (koerper) {
    const m = z.messwert.filter(x => { const d = lokal(x.daten.gemessen_am, zone).datum; return !x.daten.ausgeblendet && gruppen.includes(messGruppe(x.daten.art)) && (!von || d >= von) && (!bis || d <= bis) })
    if (m.length) {
      abschnitt(doc, t('export.pdf.messwerte'))
      await tabelle(doc, [[t('export.spalte.gemessen_am'), 95], [t('export.spalte.art'), 170], [t('export.spalte.wert'), 70, true], [t('export.spalte.bedingung'), 160]],
        m.sort((a, b) => (a.daten.gemessen_am < b.daten.gemessen_am ? 1 : -1)).map(x => [zeitText(x.daten.gemessen_am, zone), messName(x.daten), zahlDe(x.daten.wert) + ' ' + x.daten.einheit, x.daten.bedingung || '–']))
      // Einzelmessung je Stelle: nur Ausgangswert (07_Entwicklung §4)
      // Einzelmessung je Stelle: Ausgangswert nur, wenn es überhaupt nur diese gibt (ganzer Verlauf gelesen); sonst Stand
      const einzeln = messReihen(z, { zone, von, bis, gruppen, vollstaendig: !von }).filter(x => x.punkte.length === 1)
      const ausgang = einzeln.filter(x => x.ausgangswert), stand = einzeln.filter(x => !x.ausgangswert)
      const namen = async (schluessel, liste) => { for (let i = 0; i < liste.length; i += 200) { await luft(); doc.font('normal').fontSize(8.5).fillColor(LEISE).text(t(schluessel, { liste: liste.slice(i, i + 200).map(messName).join(', ') }), 50) } }
      await namen('export.fortschritt.ausgangswert', ausgang)
      await namen('export.fortschritt.stand_jahr', stand)
    } else if (!gruppen.length) { doc.moveDown(1); doc.font('normal').fontSize(8.5).fillColor(LEISE).text(t('export.fortschritt.koerper_aus'), 50) }
  } else if (hat('profil')) { doc.moveDown(1); doc.font('normal').fontSize(8.5).fillColor(LEISE).text(t('export.pdf.ohne_koerperdaten'), 50) }
  // Fußzeile auf jeder Seite
  const seiten = doc.bufferedPageRange()
  for (let i = 0; i < seiten.count; i++) {
    doc.switchToPage(seiten.start + i)
    doc.page.margins.bottom = 0 // sonst beginnt der Text unter dem Rand eine neue Seite
    doc.font('normal').fontSize(7.5).fillColor(LEISE).text(t('export.pdf.fuss', { seite: i + 1, von: seiten.count }), 50, doc.page.height - 32, { width: breite, align: 'right', lineBreak: false })
  }
  doc.end()
  return fertig
}
const testName = (test) => t('export.test.' + test.replace(/^zusatz_.*/, 'zusatz'), { karte: test.slice(7) })
/** Name einer Testreihe mit Seite und Variante; Einheit in Worten; A2 mit 0 kg heißt „ohne Zusatzscheiben“. */
const MERK_AUSWAHL = ['zaehlweise', 'endregel']
const merkWert = (k, v) => (typeof v === 'number' ? zahlDe(v) : k === 'aufbau' ? tagText(v) : MERK_AUSWAHL.includes(k) ? t('export.wert.' + k + '.' + v) : String(v))
const merkText = (x) => (x.merkmale || []).filter(([k]) => k !== 'variante').map(([k, v]) => t('export.feld.' + k) + ' ' + merkWert(k, v)).join(', ')
const testTitel = (x) => testName(x.test) + (x.seite ? ' ' + t('export.seite.' + x.seite) : '') + (x.variante ? ' · ' + t('export.var.' + x.variante) : '') + (merkText(x) ? ' · ' + merkText(x) : '')
const testEinheit = (x) => (x.einheit ? ' ' + t('export.einheit.' + x.einheit) : '')
const testWert = (x, w) => (x.test === 'zusatz_A2' && x.einheit === 'kg' && Number(w) === 0 ? t('export.a2_ohne_scheiben') : zahlDe(w) + testEinheit(x))

// ---------- Routen ----------

async function zielBenutzer(app, req) {
  const { pool } = app
  const ziel = req.query.benutzer && req.query.benutzer !== req.benutzer.id ? req.query.benutzer : null
  if (ziel && req.benutzer.rolle !== 'admin') throw new Fehler(403, 'fehler.keine_rechte')
  if (ziel === 'alle') return (await pool.query('SELECT id, name FROM benutzer ORDER BY name')).rows
  if (ziel) {
    const { rows: [b] } = await pool.query('SELECT id, name FROM benutzer WHERE id = $1', [ziel])
    if (!b) throw new Fehler(404, 'benutzer.unbekannt')
    return [b]
  }
  return [{ id: req.benutzer.id, name: req.benutzer.name }]
}
/** Millisekunden eines Kalendertags 'JJJJ-MM-TT' (0 Uhr UTC) oder null, wenn es den Tag nicht gibt. */
function tagMs(tag) {
  const ms = Date.parse(tag + 'T00:00:00Z')
  return Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== tag ? null : ms
}
const TAG_MS = 86_400_000
function optionen(req) {
  const q = req.query
  const zone = q.zone || 'Europe/Berlin'
  if (!zoneGueltig(zone)) throw new Fehler(400, 'fehler.eingabe')
  if ((q.von && tagMs(q.von) === null) || (q.bis && tagMs(q.bis) === null)) throw new Fehler(400, 'fehler.eingabe')
  if (q.von && q.bis && q.von > q.bis) throw new Fehler(400, 'export.zeitraum')
  const von = q.von || null, bis = q.bis || null
  // Zeitraum für den Vorfilter in der Datenbank (vorfilter): Zeitpunkte um zwei Tage erweitert, Kalendertage genau
  const zeitraum = von || bis ? { von, bis, ab: von ? new Date(tagMs(von) - 2 * TAG_MS).toISOString() : null, bisVor: bis ? new Date(tagMs(bis) + 3 * TAG_MS).toISOString() : null } : null
  return { von, bis, zone, zeitraum, bereiche: q.bereiche ? q.bereiche.split(',') : BEREICHE, koerperdaten: q.koerperdaten === 'ja' }
}
/** Name im Dateinamen nur aus unkritischen Zeichen (Content-Disposition, Ordner im ZIP). */
const dateiName = (n) => String(n).toLowerCase().replace(/[^a-z0-9._-]+/g, '_').replace(/^[._]+/, '').slice(0, 60) || 'person'
const heuteName = (zone) => lokal(new Date().toISOString(), zone).datum

export default async function (app) {
  const { pool } = app
  const grenze = { rateLimit: { max: 10, timeWindow: '1 minute' } }

  // Ein Export zur Zeit (Prüfbericht S3): Lesen, Bauen und Packen laufen nacheinander, damit nie mehrere große Exporte
  // zugleich im Speicher liegen; je Person gilt die Menge aus EXPORT_GRENZEN.
  app.get('/export/csv', { config: grenze, schema: { querystring: ABFRAGE } }, async (req, reply) => {
    const o = { ...optionen(req), namen: new Map((await app.katalogBestand.liste()).map(u => [u.id, u.name])) }
    const personen = await zielBenutzer(app, req)
    const gepackt = await nacheinander('export', async () => {
      const dateien = {}
      await exportLesen(pool, personen, o.zeitraum, (b, z) => {
        for (const [n, inhalt] of Object.entries(csvDateien(z, o))) dateien[personen.length > 1 ? dateiName(b.name) + '/' + n : n] = inhalt
      })
      // ZIP im Hintergrund packen (fflate nutzt dafür Worker), damit der Event-Loop für alle anderen frei bleibt (Audit M14)
      return new Promise((ok, f) => zip(dateien, { level: 6, mtime: new Date() }, (err, d) => (err ? f(err) : ok(d))))
    })
    for (const b of personen) if (b.id !== req.benutzer.id) await protokoll(pool, req.benutzer.id, 'export.fremd', b.id, { art: 'csv', bereiche: o.bereiche })
    const name = `kellersthenic-${personen.length > 1 ? 'alle' : dateiName(personen[0].name)}-${heuteName(o.zone)}.zip`
    reply.header('Content-Disposition', `attachment; filename="${name}"`).header('Cache-Control', 'no-store').type('application/zip')
    return reply.send(Buffer.from(gepackt))
  })

  app.get('/export/pdf', { config: grenze, schema: { querystring: ABFRAGE } }, async (req, reply) => {
    if (req.query.benutzer === 'alle') throw new Fehler(400, 'fehler.eingabe')
    const o = optionen(req)
    const [b] = await zielBenutzer(app, req)
    const { rows: [k] } = await pool.query('SELECT anzeigename FROM benutzer WHERE id = $1', [b.id])
    const katalog = new Map((await app.katalogBestand.liste()).map(u => [u.id, u]))
    const pdf = await nacheinander('export', async () => {
      let z
      await exportLesen(pool, [b], o.zeitraum, (_, zeilen) => { z = zeilen })
      return pdfBauen(z, { ...o, name: k.anzeigename, katalog })
    })
    if (b.id !== req.benutzer.id) await protokoll(pool, req.benutzer.id, 'export.fremd', b.id, { art: 'pdf', koerperdaten: o.koerperdaten })
    reply.header('Content-Disposition', `attachment; filename="kellersthenic-${dateiName(b.name)}-${heuteName(o.zone)}.pdf"`).header('Cache-Control', 'no-store').type('application/pdf')
    return reply.send(pdf)
  })
}
