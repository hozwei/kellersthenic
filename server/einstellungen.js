// Liest und prüft die Umgebungsvariablen. Fehler brechen den Start mit klarer Meldung ab.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const WURZEL = fileURLToPath(new URL('../', import.meta.url))

export class EinstellungsFehler extends Error {}

/** Wert aus VAR oder aus der Datei in VAR_DATEI (Docker-Secret). */
function geheim(env, name) {
  const datei = env[name + '_DATEI']
  if (datei) {
    try { return readFileSync(datei, 'utf8').replace(/\r?\n$/, '') }
    catch (e) {
      // Compose hängt Secret-Dateien mit Besitzer und Rechten vom Rechner ein; ohne Leserecht für diese UID bricht der Start ab
      const uid = e.code === 'EACCES' && process.getuid ? `; der Dienst läuft als UID ${process.getuid()} und braucht Leserecht auf die Datei` : ''
      throw new EinstellungsFehler(`${name}_DATEI: Datei ${datei} nicht lesbar (${e.code}${uid})`)
    }
  }
  return env[name] || undefined
}

function zahl(env, name, vorgabe, min, max) {
  const roh = env[name]
  if (roh === undefined || roh === '') return vorgabe
  const n = Number(roh)
  if (!Number.isInteger(n) || n < min || n > max) throw new EinstellungsFehler(`${name}: ganze Zahl zwischen ${min} und ${max} erwartet, nicht „${roh}“`)
  return n
}

/** @typedef {ReturnType<typeof lesen>} Einstellungen */

/** @param {Record<string,string|undefined>} env */
export function lesen(env = process.env) {
  if (!env.KS_URL) throw new EinstellungsFehler('KS_URL fehlt (öffentliche Adresse, z. B. https://sport.example.org)')
  let url
  try { url = new URL(env.KS_URL) } catch { throw new EinstellungsFehler(`KS_URL ist keine gültige Adresse: ${env.KS_URL}`) }
  if (!['https:', 'http:'].includes(url.protocol)) throw new EinstellungsFehler('KS_URL muss mit https:// beginnen')
  if (url.pathname !== '/' || url.search || url.hash) throw new EinstellungsFehler('KS_URL ohne Pfad angeben (eigene Domain oder Subdomain)')

  const uhr = env.KS_SICHERUNG_UHRZEIT || '03:15'
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(uhr)) throw new EinstellungsFehler(`KS_SICHERUNG_UHRZEIT im Format HH:MM, nicht „${uhr}“`)

  const db = {
    host: env.KS_DB_HOST || 'db',
    port: zahl(env, 'KS_DB_PORT', 5432, 1, 65535),
    database: env.KS_DB_NAME || 'kellersthenic',
    user: env.KS_DB_BENUTZER || 'kellersthenic',
    password: geheim(env, 'KS_DB_PASSWORT')
  }

  let oidc = null
  if (env.KS_OIDC_AUSSTELLER) {
    const fehlt = ['KS_OIDC_CLIENT_ID', 'KS_OIDC_GRUPPE'].filter(n => !env[n])
    const secret = geheim(env, 'KS_OIDC_CLIENT_SECRET')
    if (!secret) fehlt.push('KS_OIDC_CLIENT_SECRET')
    if (fehlt.length) throw new EinstellungsFehler(`OIDC eingeschaltet (KS_OIDC_AUSSTELLER), es fehlt: ${fehlt.join(', ')}`)
    if (env.KS_OIDC_ALG && !/^(RS|PS|ES)(256|384|512)$|^EdDSA$|^Ed25519$/.test(env.KS_OIDC_ALG)) throw new EinstellungsFehler(`KS_OIDC_ALG: nur asymmetrische Verfahren (RS256, PS256, ES256, EdDSA …), nicht „${env.KS_OIDC_ALG}“`)
    oidc = {
      aussteller: env.KS_OIDC_AUSSTELLER,
      clientId: env.KS_OIDC_CLIENT_ID,
      clientSecret: secret,
      gruppe: env.KS_OIDC_GRUPPE,
      gruppenClaim: env.KS_OIDC_GRUPPEN_CLAIM || 'groups',
      name: env.KS_OIDC_NAME || 'Nextcloud',
      scope: env.KS_OIDC_SCOPE || 'openid profile email groups',
      // nur für Tests mit lokalem Anbieter über http; im Image (NODE_ENV=production) ohne Wirkung (Audit N18)
      unsicherHttp: env.KS_OIDC_UNSICHER_HTTP === 'ja' && env.NODE_ENV !== 'production',
      // Signaturverfahren des ID-Tokens (geprüft gegen die Schlüssel des Anbieters, ASVS 9.1.1; nur asymmetrische)
      alg: env.KS_OIDC_ALG || 'RS256'
    }
  }

  // Adressen des Reverse Proxys (IP oder CIDR, durch Komma getrennt). Ohne Angabe wird X-Forwarded-For ignoriert.
  const proxy = (env.KS_PROXY || '').split(',').map(s => s.trim()).filter(Boolean)
  for (const p of proxy) if (!/^[0-9a-fA-F:.]+(\/\d{1,3})?$/.test(p)) throw new EinstellungsFehler(`KS_PROXY: „${p}“ ist keine IP-Adresse oder kein Netz (CIDR)`)

  // Schlüssel für die TOTP-Schlüssel in der Datenbank (server/totp.js), außerhalb der Datenbank; mindestens 32 Zeichen
  const totpSchluessel = geheim(env, 'KS_TOTP_SCHLUESSEL')
  if (totpSchluessel !== undefined && totpSchluessel.length < 32) throw new EinstellungsFehler('KS_TOTP_SCHLUESSEL: mindestens 32 Zeichen (z. B. openssl rand -base64 32)')

  return {
    url: url.origin,
    totpSchluessel,
    proxy,
    sicher: url.protocol === 'https:',
    port: zahl(env, 'KS_PORT', 8080, 1, 65535),
    db,
    admin: { name: env.KS_ADMIN_NAME, passwort: geheim(env, 'KS_ADMIN_PASSWORT') },
    oidc,
    sicherung: {
      ordner: env.KS_SICHERUNG_ORDNER || '/sicherung',
      uhrzeit: uhr,
      anzahl: zahl(env, 'KS_SICHERUNG_ANZAHL', 14, 1, 365),
      vorUpdateAnzahl: 3,
      pgBin: env.KS_PG_BIN || ''
    },
    // Sitzung: gültig 30 Tage ab der letzten Nutzung, höchstens 90 Tage (lokal) bzw. KS_OIDC_SITZUNG_TAGE (OIDC, Vorgabe 14)
    sitzung: { tage: 30, maxTage: 90, oidcTage: zahl(env, 'KS_OIDC_SITZUNG_TAGE', 14, 1, 90) },
    // mitgelieferter Katalog und Modell-Paket der 3D-Ansicht (im Image fest; die Variablen sind für Entwicklung und Tests)
    katalogOrdner: env.KS_KATALOG_ORDNER || WURZEL + 'katalog',
    modelleOrdner: env.KS_MODELLE_ORDNER || WURZEL + 'web/3d'
  }
}
