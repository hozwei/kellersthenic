// Typen für die Prüfung mit tsc (JSDoc): Erweiterungen von Fastify durch app.js.
import 'fastify'
declare module 'fastify' {
  interface FastifyInstance {
    e: import('./einstellungen.js').Einstellungen
    pool: import('pg').Pool
    katalogBestand: import('./katalog/bestand.js').Bestand
    totpKey: Buffer
    routen: { method: string | string[], url: string, schema?: any, config?: any }[]
  }
  interface FastifyRequest {
    benutzer: { id: string, name: string, anzeigename: string, email: string | null, rolle: 'admin' | 'benutzer', erster_admin: boolean, passwort_aendern: boolean, lokal: boolean, totp: boolean, totp_einrichten: boolean } | null
    sitzungHash: Buffer | null
    sitzungArt: 'lokal' | 'oidc'
    verbindung: { id: string, name: string, richtung: 'lesen' | 'schreiben' | 'beide' } | null
  }
  interface FastifySchema {
    summary?: string
    description?: string
  }
  interface FastifyContextConfig {
    recht?: 'oeffentlich' | 'angemeldet' | 'admin' | 'verbindung'
    trotzPasswortPflicht?: boolean
    trotzTotpPflicht?: boolean
    /** Große Antwort packen; nie für Antworten mit Geheimnissen (server/packen.js) */
    packen?: boolean
  }
}
