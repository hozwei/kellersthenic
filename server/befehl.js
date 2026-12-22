#!/usr/bin/env node
// Befehle im Container:
//   kellersthenic migrieren                   Datenbank anpassen (macht auch der Start)
//   kellersthenic sichern                     Handsicherung jetzt schreiben (Art hand, wie „Jetzt sichern“ in der App)
//   kellersthenic sicherungen                 vorhandene Sicherungen auflisten
//   kellersthenic wiederherstellen <datei>    Sicherung zurückspielen (Dienst vorher stoppen)
//   kellersthenic admin-passwort <name>       neues Einmalpasswort (72 Stunden) für ein lokales Konto
//   kellersthenic totp-zuruecksetzen <name>   zweiten Faktor zurücksetzen (Handy verloren); bei der nächsten Anmeldung neu einrichten
import { basename, join } from 'node:path'
import { lesen } from './einstellungen.js'
import { pool as neuerPool } from './db.js'
import { migrieren } from './migration.js'
import * as sicherung from './sicherung.js'
import { hashen, zufallsPasswort } from './passwort.js'
import { totpZuruecksetzen } from './module/benutzer.js'

const [befehl, arg] = process.argv.slice(2)
const log = (s) => console.log(s)

async function main() {
  const e = lesen({ KS_URL: 'http://localhost', ...process.env })
  const pool = neuerPool(e.db, 'kellersthenic-befehl')
  try {
    switch (befehl) {
      case 'migrieren':
        log((await migrieren(pool, { log, vorher: async (o, s) => { const v = await sicherung.vorUpdateSichern(e, o, s); log(`${v.neu ? 'gesichert' : 'Sicherung besteht schon'}: ${v.name}`) } })).length ? 'fertig' : 'nichts zu tun'); break
      // Handsicherung wie „Jetzt sichern“ in der App: zählt nicht zu den nächtlichen (eigene Aufbewahrung)
      case 'sichern': log(await sicherung.sichern(e, 'hand')); break
      case 'sicherungen': for (const s of await sicherung.liste(e)) log(`${s.zeit}  ${(s.groesse / 1024).toFixed(0).padStart(8)} KB  ${s.name}`); break
      case 'wiederherstellen': {
        if (!arg) throw new Error('Datei angeben: kellersthenic wiederherstellen <name oder pfad>')
        const p = arg.includes('/') ? arg : join(e.sicherung.ordner, basename(arg))
        await sicherung.wiederherstellen(e, p, log, pool)
        log(`Zurückgespielt: ${p}. Jetzt den Dienst wieder starten.`)
        log('Danach melden sich alle neu an. Passwörter und zweite Faktoren haben den Stand der Sicherung.')
        break
      }
      case 'admin-passwort': {
        if (!arg) throw new Error('Benutzernamen angeben')
        const pw = zufallsPasswort()
        // nur lokale Konten (nicht Konten, die sich nur über OIDC anmelden); ein deaktiviertes Konto bleibt deaktiviert (Audit N8)
        const { rows: k } = await pool.query(`SELECT id, aktiv, passwort_hash IS NOT NULL AS lokal, EXISTS (SELECT 1 FROM oidc_identitaet o WHERE o.benutzer_id = b.id) AS oidc FROM benutzer b WHERE name = $1`, [arg.toLowerCase()])
        if (!k[0]) throw new Error(`Kein Konto „${arg}“`)
        if (k[0].oidc && !k[0].lokal) throw new Error(`„${arg}“ meldet sich nur über OIDC an und bekommt kein Passwort`)
        const r = await pool.query(`UPDATE benutzer SET passwort_hash = $2, passwort_aendern = true, einmal_bis = now() + interval '72 hours' WHERE id = $1 RETURNING id`, [k[0].id, await hashen(pw)])
        if (!k[0].aktiv) log(`Hinweis: „${arg}“ ist deaktiviert; ein Admin kann es in der Benutzerverwaltung wieder aktivieren.`)
        await pool.query('DELETE FROM sitzung WHERE benutzer_id = $1', [r.rows[0].id])
        await pool.query('DELETE FROM anmeldeschritt WHERE benutzer_id = $1', [r.rows[0].id])
        await pool.query('DELETE FROM anmeldeversuch WHERE name = $1', [arg.toLowerCase()])
        await pool.query(`INSERT INTO protokoll (aktion, ziel) VALUES ('benutzer.passwort_befehl', $1)`, [r.rows[0].id])
        log(`Einmalpasswort für ${arg} (gilt 72 Stunden): ${pw}`)
        break
      }
      case 'totp-zuruecksetzen': {
        if (!arg) throw new Error('Benutzernamen angeben')
        const { rows: k } = await pool.query('SELECT id, totp_seit IS NOT NULL AS totp FROM benutzer WHERE name = $1', [arg.toLowerCase()])
        if (!k[0]) throw new Error(`Kein Konto „${arg}“`)
        await totpZuruecksetzen(pool, k[0].id)
        await pool.query(`INSERT INTO protokoll (aktion, ziel) VALUES ('benutzer.totp_befehl', $1)`, [k[0].id])
        log(k[0].totp ? `Zweiter Faktor für ${arg} zurückgesetzt; alle Sitzungen beendet. Bei der nächsten Anmeldung neu einrichten.` : `${arg} hatte keinen zweiten Faktor; alle Sitzungen beendet.`)
        break
      }
      default:
        log('Befehle: migrieren | sichern | sicherungen | wiederherstellen <datei> | admin-passwort <name> | totp-zuruecksetzen <name>')
        process.exitCode = befehl ? 2 : 0
    }
  } finally { await pool.end() }
}
main().catch(err => { console.error(`Fehler: ${err.message}`); process.exit(1) })
