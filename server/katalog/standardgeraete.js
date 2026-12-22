// Standardbestand: Von Anfang an stehen allen alle Geräte zur Auswahl, zu denen der Katalog Übungen hat (STANDARDGERAETE).
// Wer womit trainiert, wählt jede Person selbst; ausgewählt ist nichts. Der Admin kann löschen, sperren und ergänzen.
import { transaktion } from '../db.js'
import { STANDARDGERAETE } from './regeln.js'

/** Orte, mit denen eine neue Installation beginnt. */
export const STANDARDORTE = [{ name: 'Zuhause', art: 'drinnen' }, { name: 'Im Freien', art: 'draussen' }]

/**
 * Trägt an einem Ort die Geräte des Standardbestands ein, von denen dort noch keine Funktion vorhanden ist.
 * Sie stehen hinter den Geräten, die der Admin selbst eingetragen hat. Ergebnis: Zahl der neuen Geräte.
 * @param {any} c Verbindung in einer Transaktion @param {{id: string, art: string}} ort
 */
export async function standardErgaenzen(c, ort) {
  const { rows } = await c.query('SELECT DISTINCT a.funktion FROM geraet g JOIN geraet_ausfuehrung a ON a.geraet_id = g.id WHERE g.ort_id = $1', [ort.id])
  const da = new Set(rows.map(r => r.funktion))
  let n = 0
  for (const [i, g] of STANDARDGERAETE.entries()) {
    if (!g.lage.includes(ort.art) || g.funktionen.some(f => da.has(f))) continue
    const { rows: [neu] } = await c.query('INSERT INTO geraet (ort_id, typ, name, reihenfolge) VALUES ($1, $2, $3, $4) RETURNING id', [ort.id, g.typ, g.name, 100 + i])
    await c.query('INSERT INTO geraet_ausfuehrung (geraet_id, funktion) SELECT $1, unnest($2::text[])', [neu.id, g.funktionen])
    n++
  }
  return n
}

/**
 * Einmal je Installation (Merker in einstellung), beim ersten Start mit dieser Fassung: ohne Ort zwei Orte mit allen Geräten,
 * sonst an jedem vorhandenen Ort die fehlenden Geräte. Was der Admin danach löscht, bleibt gelöscht.
 * @param {any} pool @param {(text: string) => void} [log]
 */
export async function standardbestand(pool, log) {
  return transaktion(pool, async (c) => {
    const merker = await c.query(`INSERT INTO einstellung (schluessel, wert) VALUES ('standardgeraete', '{"fassung": 1}') ON CONFLICT DO NOTHING`)
    if (!merker.rowCount) return null
    let { rows: orte } = await c.query('SELECT id, name, art FROM ort ORDER BY reihenfolge, name')
    if (!orte.length) {
      for (const [i, o] of STANDARDORTE.entries()) await c.query('INSERT INTO ort (name, art, reihenfolge) VALUES ($1, $2, $3)', [o.name, o.art, i])
      orte = (await c.query('SELECT id, name, art FROM ort ORDER BY reihenfolge, name')).rows
    }
    const ergebnis = []
    for (const o of orte) ergebnis.push({ ort: o.name, geraete: await standardErgaenzen(c, o) })
    await c.query(`INSERT INTO protokoll (aktion, angaben) VALUES ('bestand.standard', $1)`, [JSON.stringify({ orte: ergebnis })])
    log?.(`Gerätebestand: ${ergebnis.map(e => `${e.ort} ${e.geraete} Geräte ergänzt`).join(', ')}`)
    return ergebnis
  })
}
