// Aufbewahrung (ASVS 14.2.4; Audit M15, N16): läuft jede Nacht nach der Sicherung.
//
// - Gelöschte Einträge (Grabsteine) behalten 30 Tage ihren Inhalt (andere Geräte gleichen die Löschung ab, Wiederherstellen
//   mit den Kindern ist möglich); danach werden sie entfernt. Bis zu ihrer höchsten Änderungsnummer merkt sich die Datenbank
//   je Person den Stand (`abgleich_bereinigt`); ein Gerät mit älterem Stand bekommt „voll“ und lädt alles neu.
//   Das Profil bleibt.
// - Eigene Übungen (Abgleich L13): Der Coach des Besitzers braucht eine gelöschte eigene Übung, solange sie in seinem Verlauf
//   (Einheiten der letzten VERLAUF_TAGE) oder in einer seiner Vorlagen steht, und zwar nur Name, Muskeln, Geräte, Orte und
//   Art, Seite, Stufe, Technik (eigene.js, KURZ). Nach 30 Tagen wird ein solcher Grabstein darauf verschlankt, jeder andere
//   entfernt; über GRENZEN…grabsteine.zeilen je Person gehen die ältesten. Andere Personen sehen gelöschte Übungen ohnehin
//   nicht (ihr Verlauf trägt den Namen selbst; aus einem alten Stand gewählt wird es eine freie Aktivität). Alte Grabsteine
//   zählen nicht gegen die Grenze (abgleich.js, gezaehlt).
// - Unterlegene Fassungen aus Konflikten 90 Tage, Protokoll 365 Tage, abgelaufene Sitzungen und Gerätekennungen sofort,
//   Fehlversuche 1 Tag. Sicherungen enthalten gelöschte Daten noch so lange, wie sie aufbewahrt werden (KS_SICHERUNG_ANZAHL).
import { TABELLEN, GRENZEN, alleBenutzerSperren, benutzerSperre } from './module/abgleich.js'
import { transaktion } from './db.js'
import { VERLAUF_TAGE } from '../gemeinsam/coach/index.js'

export const FRISTEN = { grabstein: 30, konflikt: 90, protokoll: 365 }
const OHNE = new Set(['profil', 'eigene_uebung'])
/**
 * DELETE … RETURNING benutzer_id, aenderung_nr als CTE „weg“: trägt den Stand je Person ein (ein Gerät mit älterem Stand lädt
 * neu) und liefert die Zahl der entfernten Zeilen (n; rowCount zählte nur die eingetragenen Personen).
 */
const entfernen = (loeschen) => `WITH weg AS (${loeschen} RETURNING benutzer_id, aenderung_nr),
  stand AS (INSERT INTO abgleich_bereinigt (benutzer_id, bis_nr) SELECT benutzer_id, max(aenderung_nr) FROM weg GROUP BY benutzer_id
    ON CONFLICT (benutzer_id) DO UPDATE SET bis_nr = GREATEST(abgleich_bereinigt.bis_nr, EXCLUDED.bis_nr))
  SELECT count(*)::int AS n FROM weg`

/** Grabsteine eigener Übungen (Kopf der Datei). jetzt: SQL-Ausdruck. Fristen in Stunden (ohne Sprung bei der Sommerzeit). */
async function eigeneGrabsteine(pool, jetzt) {
  const g = GRENZEN.tabellen.eigene_uebung.grabsteine
  const alt = `u.geloescht_am < ${jetzt} - make_interval(hours => $1)`
  // Gebraucht: in einer nicht gelöschten Übung einer nicht gelöschten Einheit im Zeitraum des Coachs (ein Tag Reserve) oder in
  // einer nicht gelöschten Vorlage des Besitzers. Einmal gesammelt, dann als Anti-Join (nicht je Grabstein über alle Einheiten).
  const gebraucht = `gebraucht AS (
      SELECT eu.benutzer_id, eu.uebung_id FROM einheit_uebung eu JOIN einheit e ON e.id = eu.einheit_id
        WHERE eu.uebung_quelle = 'eigene' AND eu.geloescht_am IS NULL AND e.geloescht_am IS NULL AND e.begonnen_am >= ${jetzt} - make_interval(hours => $2)
      UNION
      SELECT v.benutzer_id, b->>'uebung_id' FROM vorlage v CROSS JOIN LATERAL jsonb_array_elements(v.bloecke) b
        WHERE v.geloescht_am IS NULL AND b->>'uebung_quelle' = 'eigene')`
  const stunden = [g.tage * 24, (VERLAUF_TAGE + 1) * 24]
  const { rows: [r1] } = await pool.query(`WITH ${gebraucht} ${entfernen(`DELETE FROM eigene_uebung u WHERE ${alt}
    AND NOT EXISTS (SELECT 1 FROM gebraucht x WHERE x.benutzer_id = u.benutzer_id AND x.uebung_id = u.id::text)`).replace(/^WITH /, ', ')}`, stunden)
  // Obergrenze je Person: die ältesten alten Grabsteine gehen zuerst
  const { rows: [r2] } = await pool.query(entfernen(`DELETE FROM eigene_uebung WHERE id IN (SELECT id FROM (SELECT u.id,
      row_number() OVER (PARTITION BY u.benutzer_id ORDER BY u.geloescht_am DESC, u.id DESC) AS n FROM eigene_uebung u WHERE ${alt}) x
      WHERE n > $2)`), [stunden[0], g.zeilen])
  // Verschlanken auf das, was der Coach liest (eigene.js, KURZ), einmal je Grabstein; je Person unter ihrer Sperre, damit ihre
  // Änderungsnummern in Reihenfolge bleiben (abgleich.js, benutzerSperre)
  const schlank = `jsonb_strip_nulls(jsonb_build_object('art', u.daten->'art', 'seite', u.daten->'seite', 'level', u.daten->'level', 'technik', u.daten->'technik'))`
  const { rows: personen } = await pool.query(`SELECT DISTINCT u.benutzer_id FROM eigene_uebung u WHERE ${alt} AND u.daten <> ${schlank}`, [stunden[0]])
  let verschlankt = 0
  for (const { benutzer_id: b } of personen) {
    verschlankt += await transaktion(pool, async (c) => {
      await benutzerSperre(c, b)
      return (await c.query(`UPDATE eigene_uebung u SET daten = ${schlank} WHERE u.benutzer_id = $2 AND ${alt} AND u.daten <> ${schlank}`, [stunden[0], b])).rowCount ?? 0
    })
  }
  return { entfernt: r1.n + r2.n, verschlankt }
}

/** @param {import('pg').Pool} pool */
export async function aufraeumen(pool, jetzt = 'now()') {
  const ergebnis = { grabsteine: 0 }
  // Kinder vor Eltern, damit jede entfernte Zeile ihre Nummer in den Stand einträgt (sonst nähme sie die Kaskade mit).
  // Unter der Sperre aller Personen: Verweise auf eine Vorlage oder ein Ziel werden dabei leer (ON DELETE SET NULL) und bekommen
  // neue Änderungsnummern; ohne Sperre könnte ein Gerät, das gerade abgleicht, sie überspringen.
  await transaktion(pool, async (c) => {
    await alleBenutzerSperren(c)
    for (const t of Object.keys(TABELLEN).reverse()) {
      if (OHNE.has(t)) continue
      const { rows: [r] } = await c.query(entfernen(`DELETE FROM ${t} WHERE geloescht_am < ${jetzt} - make_interval(days => $1)`), [FRISTEN.grabstein])
      ergebnis.grabsteine += r.n
    }
  })
  const eigene = await eigeneGrabsteine(pool, jetzt)
  ergebnis.grabsteine += eigene.entfernt
  ergebnis.verschlankt = eigene.verschlankt
  ergebnis.konflikte = (await pool.query(`DELETE FROM abgleich_konflikt WHERE erstellt_am < ${jetzt} - make_interval(days => $1)`, [FRISTEN.konflikt])).rowCount
  ergebnis.protokoll = (await pool.query(`DELETE FROM protokoll WHERE zeit < ${jetzt} - make_interval(days => $1)`, [FRISTEN.protokoll])).rowCount
  await pool.query(`DELETE FROM sitzung WHERE laeuft_ab < now()`)
  await pool.query(`DELETE FROM anmeldeschritt WHERE laeuft_ab < now()`)
  await pool.query(`UPDATE benutzer SET totp_neu = NULL, totp_neu_bis = NULL WHERE totp_neu_bis < now()`)
  await pool.query(`DELETE FROM anmeldegeraet WHERE laeuft_ab < now()`)
  await pool.query(`DELETE FROM anmeldeversuch WHERE zeit < now() - interval '1 day'`)
  return ergebnis
}
