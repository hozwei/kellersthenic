// Aufbewahrung (ASVS 14.2.4; Audit M15, N16): läuft jede Nacht nach der Sicherung.
//
// - Gelöschte Einträge (Grabsteine) behalten 30 Tage ihren Inhalt (andere Geräte gleichen die Löschung ab, Wiederherstellen
//   mit den Kindern ist möglich); danach werden sie entfernt. Bis zu ihrer höchsten Änderungsnummer merkt sich die Datenbank
//   je Person den Stand (`abgleich_bereinigt`); ein Gerät mit älterem Stand bekommt „voll“ und lädt alles neu.
//   Eigene Übungen (auch von anderen genutzt) und das Profil bleiben.
// - Unterlegene Fassungen aus Konflikten 90 Tage, Protokoll 365 Tage, abgelaufene Sitzungen und Gerätekennungen sofort,
//   Fehlversuche 1 Tag. Sicherungen enthalten gelöschte Daten noch so lange, wie sie aufbewahrt werden (KS_SICHERUNG_ANZAHL).
import { TABELLEN } from './module/abgleich.js'

export const FRISTEN = { grabstein: 30, konflikt: 90, protokoll: 365 }
const OHNE = new Set(['profil', 'eigene_uebung'])

/** @param {import('pg').Pool} pool */
export async function aufraeumen(pool, jetzt = 'now()') {
  const ergebnis = { grabsteine: 0 }
  // Kinder vor Eltern, damit jede entfernte Zeile ihre Nummer in den Stand einträgt (sonst nähme sie die Kaskade mit).
  for (const t of Object.keys(TABELLEN).reverse()) {
    if (OHNE.has(t)) continue
    const { rowCount } = await pool.query(`WITH weg AS (DELETE FROM ${t} WHERE geloescht_am < ${jetzt} - make_interval(days => $1) RETURNING benutzer_id, aenderung_nr)
      INSERT INTO abgleich_bereinigt (benutzer_id, bis_nr) SELECT benutzer_id, max(aenderung_nr) FROM weg GROUP BY benutzer_id
      ON CONFLICT (benutzer_id) DO UPDATE SET bis_nr = GREATEST(abgleich_bereinigt.bis_nr, EXCLUDED.bis_nr)`, [FRISTEN.grabstein])
    ergebnis.grabsteine += rowCount ?? 0
  }
  ergebnis.konflikte = (await pool.query(`DELETE FROM abgleich_konflikt WHERE erstellt_am < ${jetzt} - make_interval(days => $1)`, [FRISTEN.konflikt])).rowCount
  ergebnis.protokoll = (await pool.query(`DELETE FROM protokoll WHERE zeit < ${jetzt} - make_interval(days => $1)`, [FRISTEN.protokoll])).rowCount
  await pool.query(`DELETE FROM sitzung WHERE laeuft_ab < now()`)
  await pool.query(`DELETE FROM anmeldeschritt WHERE laeuft_ab < now()`)
  await pool.query(`UPDATE benutzer SET totp_neu = NULL, totp_neu_bis = NULL WHERE totp_neu_bis < now()`)
  await pool.query(`DELETE FROM anmeldegeraet WHERE laeuft_ab < now()`)
  await pool.query(`DELETE FROM anmeldeversuch WHERE zeit < now() - interval '1 day'`)
  return ergebnis
}
