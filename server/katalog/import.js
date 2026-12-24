// Übernimmt den mitgelieferten Katalog (katalog/Katalog.json, Grunduebungen.json, Begriffe.json) beim Start.
// Neue und geänderte Ausführungen nach Prüfsumme; Anpassungen des Admins bleiben getrennt. Hat sich eine angepasste
// Ausführung im Image geändert, entsteht ein Konflikt zur Wahl. Ausblendungen bleiben immer. Gelöscht wird nichts.
// Ausgeschlossene (gestrichene) Ausführungen des Katalogs übernimmt die Installation nicht. War eine schon da, gilt sie als nicht mehr
// mitgeliefert (im_image falsch): Sie erscheint nirgends mehr, ihre letzten Daten bleiben für den aufgezeichneten Verlauf.
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { transaktion } from '../db.js'
import { pruefsumme } from './regeln.js'

export class KatalogFehler extends Error {}
/** pg_advisory_xact_lock: nie zwei Importe gleichzeitig; Anpassungen nehmen sie geteilt (nicht während eines Imports). */
export const SPERRE = 4711002

const NAMEN = ['Katalog.json', 'Grunduebungen.json', 'Begriffe.json']
const fehlt = (ordner, name, e) => new KatalogFehler(`Katalog: ${name} fehlt in ${ordner} (${e.code})`)

/** Prüfsumme über die drei Dateien, stückweise gelesen (46 MB liegen so nie im Speicher). */
async function dateiSumme(ordner) {
  const h = createHash('sha256')
  for (const n of NAMEN) {
    try { for await (const teil of createReadStream(join(ordner, n), { highWaterMark: 1 << 20 })) h.update(teil) } catch (e) { throw fehlt(ordner, n, e) }
  }
  return h.digest('hex')
}

async function lesen(ordner, name) {
  let roh
  try { roh = await readFile(join(ordner, name)) } catch (e) { throw fehlt(ordner, name, e) }
  try { return { roh, json: JSON.parse(roh.toString('utf8')) } } catch { throw new KatalogFehler(`Katalog: ${name} ist kein gültiges JSON`) }
}

/** Liste des Katalogs für gestrichene Ausführungen. */
const GESTRICHEN = 'Ausgeschlossen'
/** Felder, mit denen ein Eintrag einer Liste auf eine andere Ausführung zeigt (verbindungen, varianten, nachweise, Fundstellen). */
const VERWEISE = ['ziel', 'variante', 'id']
/**
 * Katalog und Grundübungen ohne gestrichene Ausführungen und ohne Verweise auf sie: Listeneinträge, die auf eine zeigen, fallen weg, einzelne
 * Felder (alternative, ergaenzung) werden leer.
 * @returns {{katalog: any[], grund: any, weg: Set<string>}}
 */
export function ohneGestrichene(katalog, grund) {
  const weg = new Set(katalog.filter(e => e.ordnung.liste === GESTRICHEN).map(e => e.id))
  const rein = (w) => {
    if (typeof w === 'string') return weg.has(w) ? null : w
    if (Array.isArray(w)) return w.filter(x => !(typeof x === 'string' ? weg.has(x) : x && typeof x === 'object' && VERWEISE.some(f => weg.has(x[f])))).map(rein)
    return w && typeof w === 'object' ? Object.fromEntries(Object.entries(w).map(([k, v]) => [k, rein(v)])) : w
  }
  return weg.size ? { katalog: katalog.filter(e => !weg.has(e.id)).map(rein), grund: rein(grund), weg } : { katalog, grund, weg }
}

function pruefen(katalog, grund, begriffe) {
  if (!Array.isArray(katalog) || !katalog.length) throw new KatalogFehler('Katalog.json: Liste der Ausführungen erwartet')
  const ids = new Set()
  for (const e of katalog) {
    if (!e || typeof e.id !== 'string' || !/^UEB-\d{6}(-A\d+)?$/.test(e.id)) throw new KatalogFehler(`Katalog.json: ungültige ID ${e?.id}`)
    if (ids.has(e.id)) throw new KatalogFehler(`Katalog.json: doppelte ID ${e.id}`)
    ids.add(e.id)
    if (typeof e.name !== 'string' || !e.umgebung || !e.ordnung) throw new KatalogFehler(`Katalog.json: ${e.id} unvollständig`)
  }
  if (typeof grund?.version !== 'string' || !Array.isArray(grund.grunduebungen)) throw new KatalogFehler('Grunduebungen.json: version und grunduebungen erwartet')
  if (!begriffe || typeof begriffe !== 'object' || !begriffe.muskel) throw new KatalogFehler('Begriffe.json: muskel fehlt')
}

/**
 * @param {import('pg').Pool} pool
 * @param {string} ordner
 * @param {(s: string) => void} [log]
 * @returns {Promise<{version: string, unveraendert: boolean, neu: number, geaendert: number, entfallen: number, konflikte: number}>}
 */
export async function importieren(pool, ordner, log = () => {}) {
  // Der Regelfall beim Start: Die Dateien sind schon übernommen. Dann genügt die Prüfsumme; einlesen und prüfen (0,2 s, 180 MB
  // Speicher, den Node nicht zurückgibt) nur bei einer anderen Fassung. Was hier übernommen ist, wurde damals geprüft.
  const { rows: [da] } = await pool.query(`SELECT wert FROM einstellung WHERE schluessel = 'katalog'`)
  if (da?.wert?.dateien && da.wert.dateien === await dateiSumme(ordner)) {
    return { version: da.wert.version, unveraendert: true, neu: 0, geaendert: 0, entfallen: 0, konflikte: 0 }
  }
  const [k, g, b] = await Promise.all(NAMEN.map(n => lesen(ordner, n)))
  pruefen(k.json, g.json, b.json)
  const { katalog, grund } = ohneGestrichene(k.json, g.json)
  const version = g.json.version
  const dateien = createHash('sha256').update(k.roh).update(g.roh).update(b.roh).digest('hex')

  return transaktion(pool, async (c) => {
    await c.query('SELECT pg_advisory_xact_lock($1)', [SPERRE])
    const { rows: [stand] } = await c.query(`SELECT wert FROM einstellung WHERE schluessel = 'katalog'`)
    if (stand?.wert?.dateien === dateien) return { version, unveraendert: true, neu: 0, geaendert: 0, entfallen: 0, konflikte: 0 }

    const { rows: vorhanden } = await c.query(
      `SELECT k.id, k.pruefsumme, k.im_image, a.basis_pruefsumme, a.daten AS anpassung, (a.daten <> '{}'::jsonb) AS inhalt,
              EXISTS (SELECT 1 FROM katalog_konflikt c WHERE c.uebung_id = k.id AND c.entschieden_am IS NULL) AS offen
         FROM katalog_uebung k LEFT JOIN katalog_anpassung a ON a.uebung_id = k.id`)
    const alt = new Map(vorhanden.map(r => [r.id, r]))
    const zuSchreiben = []
    let neu = 0, geaendert = 0, konflikte = 0
    for (const e of katalog) {
      const summe = pruefsumme(e)
      const v = alt.get(e.id)
      if (!v) neu++
      else if (v.pruefsumme !== summe) geaendert++
      else if (v.im_image) continue
      zuSchreiben.push({ e, summe, v })
    }

    // Konflikte: Eine Anpassung beruht auf einer anderen Fassung als der neuen. Ein Konflikt entsteht nur, wenn sich ein Feld,
    // das die Anpassung belegt, zwischen ihrer Grundlage und der neuen Fassung unterscheidet; sonst geht die Anpassung still
    // auf den neuen Stand (auch reine Ausblendungen). Kehrt das Image zur Grundlage zurück, schließt sich ein offener Konflikt.
    // Geprüft werden auch unveränderte Ausführungen, deren Anpassung auf einem anderen Stand beruht (nachholen).
    const neuJe = new Map(katalog.map(e => [e.id, e]))
    const summen = new Map(zuSchreiben.map(x => [x.e.id, x.summe]))
    const kandidaten = vorhanden.filter(v => v.basis_pruefsumme != null && neuJe.has(v.id) && v.basis_pruefsumme !== (summen.get(v.id) ?? v.pruefsumme))
    const zurueck = vorhanden.filter(v => v.offen && v.basis_pruefsumme === (summen.get(v.id) ?? v.pruefsumme))
    for (const v of zurueck) {
      await c.query(`UPDATE katalog_konflikt SET entschieden_am = now(), entscheidung = 'anpassung' WHERE uebung_id = $1 AND entschieden_am IS NULL`, [v.id])
    }
    const grundlagen = new Map()
    if (kandidaten.length) {
      const { rows: g } = await c.query(
        `SELECT k.id, COALESCE((SELECT c.alt_daten FROM katalog_konflikt c WHERE c.uebung_id = k.id AND c.entschieden_am IS NULL),
                               CASE WHEN a.basis_pruefsumme = k.pruefsumme THEN k.daten END) AS grundlage
           FROM katalog_uebung k JOIN katalog_anpassung a ON a.uebung_id = k.id WHERE k.id = ANY($1)`, [kandidaten.map(v => v.id)])
      for (const r of g) grundlagen.set(r.id, r.grundlage)
    }
    for (const v of kandidaten) {
      const e = neuJe.get(v.id)
      const summe = summen.get(v.id) ?? v.pruefsumme
      const grundlage = grundlagen.get(v.id)
      const felder = Object.keys(v.anpassung || {})
      const betroffen = !grundlage || felder.some(f => pruefsumme(grundlage[f] ?? null) !== pruefsumme(e[f] ?? null))
      if (!v.inhalt || !betroffen) {
        await c.query('UPDATE katalog_anpassung SET basis_pruefsumme = $2 WHERE uebung_id = $1', [v.id, summe])
        await c.query(`UPDATE katalog_konflikt SET entschieden_am = now(), entscheidung = 'anpassung' WHERE uebung_id = $1 AND entschieden_am IS NULL`, [v.id])
        continue
      }
      const r = await c.query(
        `UPDATE katalog_konflikt SET neu_pruefsumme = $2, katalog_version = $3 WHERE uebung_id = $1 AND entschieden_am IS NULL`, [v.id, summe, version])
      if (!r.rowCount) {
        await c.query(`INSERT INTO katalog_konflikt (uebung_id, alt_pruefsumme, alt_daten, neu_pruefsumme, katalog_version)
          SELECT id, pruefsumme, daten, $2, $3 FROM katalog_uebung WHERE id = $1`, [e.id, summe, version])
      }
      konflikte++
    }

    for (let i = 0; i < zuSchreiben.length; i += 100) {
      const teil = zuSchreiben.slice(i, i + 100)
      await c.query(
        `INSERT INTO katalog_uebung (id, sprache, version_aufgenommen, version_geaendert, daten, pruefsumme, im_image, aktualisiert_am)
         SELECT x.id, 'de', x.va, x.vg, x.daten, x.summe, true, now()
           FROM jsonb_to_recordset($1::jsonb) AS x(id text, va text, vg text, daten jsonb, summe text)
         ON CONFLICT (id) DO UPDATE SET version_aufgenommen = EXCLUDED.version_aufgenommen, version_geaendert = EXCLUDED.version_geaendert,
           daten = EXCLUDED.daten, pruefsumme = EXCLUDED.pruefsumme, im_image = true, aktualisiert_am = now()`,
        [JSON.stringify(teil.map(({ e, summe }) => ({ id: e.id, va: e.version?.aufgenommen ?? null, vg: e.version?.geaendert ?? null, daten: e, summe })))])
    }
    const ids = katalog.map(e => e.id)
    const { rowCount: entfallen } = await c.query('UPDATE katalog_uebung SET im_image = false WHERE im_image AND NOT (id = ANY($1))', [ids])

    await c.query('DELETE FROM grunduebung')
    const gruppen = [...grund.grunduebungen.map(x => ({ x, archiv: false })), ...(grund.archiv || []).map(x => ({ x, archiv: true }))]
    await c.query(
      `INSERT INTO grunduebung (id, name, bereich, archiv, daten, pruefsumme)
       SELECT x.id, x.name, x.bereich, x.archiv, x.daten, x.summe FROM jsonb_to_recordset($1::jsonb) AS x(id text, name text, bereich text, archiv boolean, daten jsonb, summe text)`,
      [JSON.stringify(gruppen.map(({ x, archiv }) => ({ id: x.id, name: x.name, bereich: x.bereich ?? null, archiv, daten: x, summe: pruefsumme(x) })))])

    await c.query('DELETE FROM begriff')
    const begriffe = []
    for (const [art, inhalt] of Object.entries(b.json)) {
      if (Array.isArray(inhalt)) inhalt.forEach((w, i) => begriffe.push({ art, schluessel: String(i), wert: w }))
      else if (inhalt && typeof inhalt === 'object') for (const [s, w] of Object.entries(inhalt)) begriffe.push({ art, schluessel: s, wert: w })
      else begriffe.push({ art, schluessel: '', wert: inhalt })
    }
    await c.query(`INSERT INTO begriff (art, schluessel, wert) SELECT x.art, x.schluessel, x.wert FROM jsonb_to_recordset($1::jsonb) AS x(art text, schluessel text, wert jsonb)`,
      [JSON.stringify(begriffe)])

    await c.query(`INSERT INTO einstellung (schluessel, wert, geaendert_am) VALUES ('katalog', $1, now())
      ON CONFLICT (schluessel) DO UPDATE SET wert = EXCLUDED.wert, geaendert_am = now()`,
    [JSON.stringify({ version, dateien, anzahl: katalog.length, stand: g.json.stand ?? null })])
    log(`Katalog ${version}: ${neu} neu, ${geaendert} geändert, ${entfallen} nicht mehr im Image, ${konflikte} Konflikte`)
    return { version, unveraendert: false, neu, geaendert, entfallen, konflikte }
  })
}
