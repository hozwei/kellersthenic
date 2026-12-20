// Legt beim ersten Start den ersten Admin an (KS_ADMIN_NAME). Ohne Passwort wird eines erzeugt und einmal ausgegeben.
import { hashen, regelVerletzt, zufallsPasswort } from './passwort.js'
import { EinstellungsFehler } from './einstellungen.js'

export const STANDARDNAMEN = ['admin', 'administrator', 'root', 'sa', 'postgres', 'superuser', 'test', 'user', 'benutzer']

export async function sicherstellen(pool, e, log) {
  const { rows } = await pool.query('SELECT name FROM benutzer WHERE erster_admin')
  if (rows[0]) return null
  const name = (e.admin.name || '').trim().toLowerCase()
  if (!/^[a-z0-9][a-z0-9._-]{1,39}$/.test(name)) throw new EinstellungsFehler('KS_ADMIN_NAME fehlt oder ist ungültig (2–40 Zeichen: a–z, 0–9, . _ -). Er wird beim ersten Start gebraucht.')
  // keine erratbaren Standardnamen (ASVS 6.3.2; Audit N7)
  if (STANDARDNAMEN.includes(name)) throw new EinstellungsFehler(`KS_ADMIN_NAME „${name}“ ist ein üblicher Standardname und leicht zu erraten; bitte einen eigenen Namen wählen`)
  let passwort = e.admin.passwort
  const erzeugt = !passwort
  if (erzeugt) passwort = zufallsPasswort()
  const regel = regelVerletzt(passwort, [name])
  if (regel) throw new EinstellungsFehler(`KS_ADMIN_PASSWORT: ${regel === 'passwort.zu_kurz' ? 'mindestens 10 Zeichen' : regel === 'passwort.kontext' ? 'enthält den Namen oder „kellersthenic“' : 'zu häufig oder zu lang'}`)
  // Ein erzeugtes Passwort gilt 72 Stunden (ASVS 6.4.1; danach neues mit `kellersthenic admin-passwort <name>`)
  await pool.query(`INSERT INTO benutzer (name, anzeigename, rolle, erster_admin, passwort_hash, passwort_aendern, einmal_bis)
    VALUES ($1, $1, 'admin', true, $2, true, CASE WHEN $3 THEN now() + interval '72 hours' END)`, [name, await hashen(passwort), erzeugt])
  await pool.query(`INSERT INTO protokoll (aktion, angaben) VALUES ('benutzer.erster_admin', $1)`, [{ name }])
  if (erzeugt) log(`Erster Admin „${name}“ angelegt. Einmaliges Passwort: ${passwort}  (gilt 72 Stunden, beim ersten Anmelden ändern)`)
  else log(`Erster Admin „${name}“ angelegt.`)
  return name
}
