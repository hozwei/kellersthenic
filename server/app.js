// Baut den Fastify-Server: Sicherheitskopfzeilen, Sitzung, Rechte je Route, Module, App-Dateien.
import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import statisch from '@fastify/static'
import { randomBytes } from 'node:crypto'
import { BlockList, isIPv6 } from 'node:net'
import { adressSchluessel } from './anmeldeschutz.js'
import { Fehler, cookieName, cookieOptionen, tokenHash } from './hilfen.js'
import { createReadStream, existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createGunzip } from 'node:zlib'
import { antwortPacken } from './packen.js'
import { spracheAus, t } from './sprache.js'
import { totpPflicht } from './module/anmeldung.js'
import { verschluesselung } from './totp.js'
import anmeldung from './module/anmeldung.js'
import benutzer from './module/benutzer.js'
import oidc from './module/oidc.js'
import system from './module/system.js'
import geraete from './module/geraete.js'
import katalog from './module/katalog.js'
import abgleich from './module/abgleich.js'
import offline from './module/offline.js'
import coach from './module/coach.js'
import eigene from './module/eigene.js'
import ausfuhr from './module/export.js'
import verbindung from './module/verbindung.js'
import { Bestand } from './katalog/bestand.js'
import { dokument } from './openapi.js'
import { VERSION } from './version.js'

export { Fehler }

/** Prüfsummen der Inline-Stile im Modell-Paket (csp.json, erzeugt von werkzeuge/modelle-paket.mjs); nur gültige SHA-256-Angaben. */
function stilPruefsummen(ordner) {
  try {
    const { stil } = JSON.parse(readFileSync(ordner + '/csp.json', 'utf8'))
    return Array.isArray(stil) ? stil.filter(s => typeof s === 'string' && /^sha256-[A-Za-z0-9+/]{43}=$/.test(s)).slice(0, 20) : []
  } catch { return [] }
}
export { VERSION } from './version.js'

async function geheimnis(pool) {
  const neu = randomBytes(32).toString('base64')
  await pool.query(`INSERT INTO einstellung (schluessel, wert) VALUES ('cookie_geheimnis', to_jsonb($1::text)) ON CONFLICT DO NOTHING`, [neu])
  const { rows } = await pool.query(`SELECT wert #>> '{}' AS w FROM einstellung WHERE schluessel = 'cookie_geheimnis'`)
  return rows[0].w
}

/**
 * @param {import('./einstellungen.js').Einstellungen} e
 * @param {import('pg').Pool} pool
 */
export async function bauen(e, pool, { logger = true } = {}) {
  const app = Fastify({
    logger: logger && {
      level: 'info', redact: ['req.headers.cookie', 'req.headers.authorization'],
      // Rückruf des OIDC-Anbieters ohne Abfrage ins Log (code, state; Audit N14)
      serializers: { req: (/** @type {any} */ r) => ({ method: r.method, url: String(r.url).startsWith('/api/v1/oidc/') ? String(r.url).split('?')[0] : r.url, adresse: r.ip }) }
    },
    trustProxy: e.proxy.length ? e.proxy : false,
    bodyLimit: 256 * 1024,
    ajv: { customOptions: { removeAdditional: false, coerceTypes: false, allErrors: false },
      // ajv-formats lässt auch „urn:uuid:…“ zu; PostgreSQL kennt das nicht (22P02, also 500 statt 400)
      onCreate: (ajv) => { ajv.addFormat('uuid', /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i) } }
  })
  app.decorate('e', e)
  app.decorate('pool', pool)
  app.decorate('katalogBestand', new Bestand(pool, { modelle: e.modelleOrdner }))
  app.decorateRequest('benutzer', null)
  app.decorateRequest('sitzungHash', null)
  app.decorateRequest('sitzungArt', null)
  app.decorateRequest('verbindung', null)

  await app.register(helmet, {
    contentSecurityPolicy: { directives: {
      'default-src': ["'self'"], 'script-src': ["'self'"], 'style-src': ["'self'"], 'img-src': ["'self'", 'data:', 'blob:'],
      'font-src': ["'self'"], 'connect-src': ["'self'"], 'worker-src': ["'self'", 'blob:'], 'object-src': ["'none'"],
      'frame-ancestors': ["'none'"], 'base-uri': ["'none'"], 'form-action': ["'self'"],
      'upgrade-insecure-requests': e.sicher ? [] : null
    } },
    strictTransportSecurity: e.sicher ? { maxAge: 31536000 } : false,
    crossOriginEmbedderPolicy: false
  })
  await app.register(cookie, { secret: await geheimnis(pool) })
  // Schlüssel für die TOTP-Schlüssel in der Datenbank (server/totp.js)
  app.decorate('totpKey', await verschluesselung(pool, e.totpSchluessel, (m) => app.log.warn(m)))
  // Ratenbegrenzung je Adresse, IPv6 je /64 (Audit M2)
  await app.register(rateLimit, { global: false, keyGenerator: (req) => adressSchluessel(req.ip) })

  // Mit KS_PROXY nimmt die App Anfragen nur vom Reverse Proxy (und von 127.0.0.1 für den Healthcheck) an: kein
  // Klartext am Proxy und an TLS vorbei (ASVS 12.2.1; Audit M10). Ohne KS_PROXY Hinweis im Log, wenn X-Forwarded-For
  // ankommt (Ratenbegrenzung und Protokoll sähen sonst nur den Proxy; Audit M11).
  const proxyNetze = new BlockList()
  for (const p of e.proxy) {
    const [adresse, laenge] = p.split('/')
    const typ = isIPv6(adresse) ? 'ipv6' : 'ipv4'
    if (laenge) proxyNetze.addSubnet(adresse, Number(laenge), typ); else proxyNetze.addAddress(adresse, typ)
  }
  let gewarnt = 0
  app.addHook('onRequest', async (req) => {
    const roh = String(req.socket.remoteAddress || '')
    const quelle = /^::ffff:\d+\.\d+\.\d+\.\d+$/i.test(roh) ? roh.slice(7) : roh
    if (e.proxy.length) {
      if (quelle === '127.0.0.1' || quelle === '::1' || proxyNetze.check(quelle, isIPv6(quelle) ? 'ipv6' : 'ipv4')) return
      if (Date.now() - gewarnt > 60_000) { gewarnt = Date.now(); req.log.warn({ sicherheit: 'nicht_vom_proxy', quelle }, `Anfrage von ${quelle} abgelehnt: nicht in KS_PROXY`) }
      throw new Fehler(403, 'fehler.nur_proxy')
    }
    if (req.headers['x-forwarded-for'] && !gewarnt) {
      gewarnt = Date.now()
      req.log.warn({ quelle }, `X-Forwarded-For von ${quelle}, aber KS_PROXY ist leer: KS_PROXY auf die Adresse des Reverse Proxys setzen`)
    }
  })

  // CSRF: jede schreibende Anfrage nur von der eigenen Adresse. Geprüft wird jede Methode außer GET/HEAD/OPTIONS, nicht
  // nur Pfade, die roh mit /api/ beginnen: Der Router dekodiert den Pfad (/%61pi/… trifft /api/…; Audit M1, 20.12.2026).
  app.addHook('onRequest', async (req) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return
    // Schnittstelle der Verbindungen: Anmeldung nur mit Token im Kopf, Cookies gelten dort nicht (kein CSRF möglich).
    if (req.routeOptions.config?.recht === 'verbindung') return
    if (req.headers.origin !== e.url) throw new Fehler(403, 'fehler.herkunft')
  })

  // Sitzung lesen, nur für die API: App-Dateien und 3D-Ansicht sind öffentlich und kommen ohne die Datenbank aus.
  app.addHook('onRequest', async (req, reply) => {
    if (!req.routeOptions.url?.startsWith('/api/')) return
    const token = req.cookies[cookieName(e)]
    if (!token || token.length > 100) return
    const hash = tokenHash(token)
    const { rows } = await pool.query(
      `SELECT b.id, b.name, b.anzeigename, b.email, b.rolle, b.erster_admin, b.passwort_aendern, (b.passwort_hash IS NOT NULL) AS lokal,
              (b.totp_seit IS NOT NULL) AS totp, s.zuletzt_am, s.art
         FROM sitzung s JOIN benutzer b ON b.id = s.benutzer_id
        WHERE s.token_hash = $1 AND s.laeuft_ab > now() AND b.aktiv`, [hash])
    if (!rows[0]) { reply.clearCookie(cookieName(e), cookieOptionen(e)); return }
    const { zuletzt_am, art, ...b } = rows[0]
    req.benutzer = { ...b, totp_einrichten: totpPflicht(b, art) }
    req.sitzungHash = hash
    req.sitzungArt = art
    req.log = req.log.child({ benutzer: b.id })
    if (Date.now() - zuletzt_am.getTime() > 5 * 60_000) {
      await pool.query(`UPDATE sitzung SET zuletzt_am = now(), laeuft_ab = LEAST(now() + make_interval(days => $2), hart_bis) WHERE token_hash = $1`,
        [hash, e.sitzung.tage])
    }
  })

  // Rechte je Route: config.recht = 'oeffentlich' | 'angemeldet' (Vorgabe für /api/) | 'admin'.
  // Läuft vor der Prüfung der Eingaben, damit Unbefugte keine Auskunft über Schemas bekommen.
  // Alles außerhalb von /api/ sind App-Dateien und öffentlich.
  app.addHook('onRequest', async (req) => {
    const route = req.routeOptions.url
    if (!route || !route.startsWith('/api/')) return
    const recht = req.routeOptions.config?.recht ?? 'angemeldet'
    if (recht === 'oeffentlich') return
    // Verbindungen melden sich mit Token an; das prüft die Route selbst (preParsing), nach ihrer Ratenbegrenzung.
    if (recht === 'verbindung') return
    if (!req.benutzer) throw new Fehler(401, 'fehler.nicht_angemeldet')
    const cfg = /** @type {import('fastify').FastifyContextConfig} */ (req.routeOptions.config || {})
    if (req.benutzer.passwort_aendern && !cfg.trotzPasswortPflicht) throw new Fehler(403, 'fehler.passwort_aendern')
    // Zweiter Faktor fehlt (Sitzung mit lokalem Passwort): nur Einrichten, Konto, Sitzungen, Abmelden (Audit M4)
    if (req.benutzer.totp_einrichten && !cfg.trotzPasswortPflicht && !cfg.trotzTotpPflicht) throw new Fehler(403, 'fehler.totp_einrichten')
    if (recht === 'admin' && req.benutzer.rolle !== 'admin') throw new Fehler(403, 'fehler.keine_rechte')
  })

  app.setErrorHandler((/** @type {any} */ err, req, reply) => {
    const s = spracheAus(req.headers['accept-language'])
    // Abgelehnte Zugriffe als Warnung ins Log (ASVS 16.3.2; Audit N15)
    if (err instanceof Fehler && [401, 403, 429].includes(err.status)) req.log.warn({ sicherheit: err.schluessel, status: err.status, url: req.routeOptions.url }, 'Zugriff abgelehnt')
    else if (err.statusCode === 429) req.log.warn({ sicherheit: 'fehler.zu_viele', url: req.routeOptions.url }, 'Ratengrenze erreicht')
    if (err instanceof Fehler) return reply.code(err.status).send({ fehler: err.schluessel, meldung: t(err.schluessel, err.werte, s) })
    if (err.validation || ['22021', '22P05'].includes(err.code)) return reply.code(400).send({ fehler: 'fehler.eingabe', meldung: t('fehler.eingabe', {}, s) })
    if (err.statusCode === 429) return reply.code(429).send({ fehler: 'fehler.zu_viele', meldung: t('fehler.zu_viele', {}, s) })
    if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ fehler: 'fehler.anfrage', meldung: t('fehler.anfrage', {}, s) })
    // Datenfehler der Datenbank (SQLSTATE-Klasse 22: NUL im Text, UUID als urn:uuid:…, Datum außerhalb) sind Fehler der Eingabe
    if (/^22[0-9A-Z]{3}$/.test(String(err.code ?? ''))) {
      req.log.warn({ sqlstate: err.code, url: req.routeOptions.url }, 'Eingabe von der Datenbank abgelehnt')
      return reply.code(400).send({ fehler: 'fehler.eingabe', meldung: t('fehler.eingabe', {}, s) })
    }
    // Fehler der Datenbank ohne den Inhalt der Zeile (detail: „Failing row contains (…)“, mit Passwort-Hash oder Notizen)
    for (const k of ['detail', 'where', 'internalQuery']) delete err[k]
    req.log.error(err)
    return reply.code(500).send({ fehler: 'fehler.intern', meldung: t('fehler.intern', {}, s) })
  })

  // Antworten der API sind persönlich: nicht speichern, außer die Route setzt selbst Cache-Control (Katalogblöcke,
  // OpenAPI). ASVS 14.3.2; Audit M13.
  app.addHook('onSend', async (req, reply, nutzlast) => {
    if (String(req.routeOptions.url || req.url).startsWith('/api/') && !reply.hasHeader('cache-control')) reply.header('Cache-Control', 'no-store')
    return nutzlast
  })
  app.addHook('onSend', antwortPacken)

  // Routen für die Beschreibung der Schnittstelle (OpenAPI) sammeln; die Schemas sind dieselben, die die Eingaben prüfen.
  const routen = []
  app.addHook('onRoute', (r) => { routen.push({ method: r.method, url: r.url, schema: r.schema, config: r.config }) })
  app.decorate('routen', routen)

  await app.register(system, { prefix: '/api/v1' })
  await app.register(anmeldung, { prefix: '/api/v1' })
  await app.register(benutzer, { prefix: '/api/v1' })
  await app.register(oidc, { prefix: '/api/v1' })
  await app.register(geraete, { prefix: '/api/v1' })
  await app.register(katalog, { prefix: '/api/v1' })
  await app.register(abgleich, { prefix: '/api/v1' })
  await app.register(offline, { prefix: '/api/v1' })
  await app.register(coach, { prefix: '/api/v1' })
  await app.register(eigene, { prefix: '/api/v1' })
  await app.register(ausfuhr, { prefix: '/api/v1' })
  await app.register(verbindung, { prefix: '/api/v1' })
  // Öffentlich: Das Dokument beschreibt nur, was ohnehin im öffentlichen Quellcode steht, keine Daten der Installation.
  let openapi = null
  app.get('/api/v1/openapi.json', { config: { recht: 'oeffentlich' }, schema: { summary: 'Diese Beschreibung der Schnittstelle (OpenAPI 3.1)' } },
    async (req, reply) => reply.header('Cache-Control', 'no-cache').send(openapi ??= dokument(routen, VERSION)))

  app.setNotFoundHandler((req, reply) => {
    const unbekannt = { fehler: 'fehler.unbekannt', meldung: t('fehler.unbekannt', {}, spracheAus(req.headers['accept-language'])) }
    // Rückfall auf die Startseite nur für Seiten. Eine fehlende Datei (alter Name nach einem Update) ist ein Fehler: Die Service Worker und
    // vorabLaden legten sonst die Startseite dauerhaft unter dem Namen der Datei ab.
    const pfad = req.url.split('?')[0]
    // 3D-Ansicht: 410 statt 404. Eine offen gebliebene App fragt nach einem neuen Modell-Paket nach alten Namen, und viele verschiedene
    // 404 in wenigen Sekunden wertet eine vorgeschaltete WAF als Abtasten und sperrt das Gerät. no-store: 410 merkt sich Chromium sonst.
    if (pfad.startsWith('/3d/') && req.method === 'GET') return reply.code(410).header('Cache-Control', 'no-store').send(unbekannt)
    if (!reply.sendFile || pfad.startsWith('/api/') || /\.[a-z0-9]{1,12}$/i.test(pfad) || req.method !== 'GET') return reply.code(404).send(unbekannt)
    return reply.header('Cache-Control', 'no-cache').sendFile('index.html')
  })

  const web = fileURLToPath(new URL('../web/dist/', import.meta.url))
  if (existsSync(web)) {
    await app.register(statisch, {
      // Texte liegen gepackt daneben (web/bau.mjs: .br, .gz); ausgeliefert wird die Fassung, die der Browser annimmt.
      // index als Liste: Nur so findet das Modul die gepackte Startseite auch bei HEAD (Verfügbarkeitsprüfungen).
      root: web, index: ['index.html'], wildcard: false, preCompressed: true, globIgnore: ['**/*.{br,gz}'],
      setHeaders(reply, pfad) {
        if (/\.[0-9a-f]{12}(\.[a-z0-9]+)+$/.test(pfad)) reply.header('Cache-Control', 'public, max-age=31536000, immutable')
        else reply.header('Cache-Control', 'no-cache')
      }
    })
  }
  // 3D-Ansicht aus dem Modell-Paket (Webfassung, Uebungsformat.md „Fassung 2“). Eigene CSP: Die Geräte sind mit
  // EXT_meshopt_compression gepackt, der Decoder ist WebAssembly ('wasm-unsafe-eval' erlaubt nur das Übersetzen von
  // WebAssembly, kein eval von JavaScript). Die App bettet die Ansicht als Rahmen derselben Adresse ein.
  if (existsSync(e.modelleOrdner + '/index.html')) {
    const stile = stilPruefsummen(e.modelleOrdner)
    const csp3d = [
      "default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'", ["style-src 'self'", ...stile.map(s => `'${s}'`)].join(' '), "img-src 'self' data: blob:", "font-src 'self'",
      "connect-src 'self'", "worker-src 'self' blob:", "object-src 'none'", "frame-ancestors 'self'", "base-uri 'none'", "form-action 'none'",
      ...(e.sicher ? ['upgrade-insecure-requests'] : [])
    ].join('; ')
    app.addHook('onSend', async (req, reply, nutzlast) => {
      if (req.url.startsWith('/3d/')) { reply.header('content-security-policy', csp3d); reply.header('x-frame-options', 'SAMEORIGIN') }
      return nutzlast
    })
    // /3d/ selbst ausliefern: @fastify/static gab bei Accept-Encoding gzip (jeder Browser) für das Verzeichnis die Seite der
    // App zurück. Der Service Worker der 3D-Ansicht legt './' ab; ohne Netz zeigte der Rahmen dann die App (20.12.2026).
    const index3d = readFileSync(e.modelleOrdner + '/index.html')
    app.get('/3d/', async (req, reply) => reply.header('Cache-Control', 'no-cache').type('text/html; charset=utf-8').send(index3d))
    // Übungsdateien liegen im Modell-Paket nur gepackt (.gz, werkzeuge/modelle-paket.mjs). Jeder Browser nimmt gzip an; für einen Abruf
    // ohne (etwa über einen Proxy, der Accept-Encoding entfernt) packt der Server sie aus.
    app.addHook('onRequest', async (req, reply) => {
      const datei = /^\/3d\/(Uebungen\/[a-z0-9_]{1,80}\.[0-9a-f]{12}(?:\.[a-z0-9]{1,8}){1,2})(?:\?|$)/.exec(req.url)?.[1]
      if (!datei || (req.method !== 'GET' && req.method !== 'HEAD') || /gzip|\*/i.test(req.headers['accept-encoding'] || '')) return
      const pfad = e.modelleOrdner + '/' + datei
      if (existsSync(pfad) || !existsSync(pfad + '.gz')) return
      reply.header('Cache-Control', 'public, max-age=31536000, immutable').header('Vary', 'accept-encoding').type('application/octet-stream')
      return reply.send(req.method === 'HEAD' ? '' : createReadStream(pfad + '.gz').pipe(createGunzip()))
    })
    // Ohne ETag und Last-Modified: Im Modell-Paket tragen alle Dateien dasselbe Datum (modelle-paket.mjs), der ETag entstünde nur aus
    // Datum und Größe. Eine neue index.html gleicher Größe galt so als unverändert (304), und Geräte zeigten nach einem Update
    // dauerhaft die alte Ansicht (22.12.2026). Dateien mit Prüfsumme im Namen hält der Browser über Cache-Control.
    await app.register(statisch, {
      root: e.modelleOrdner, prefix: '/3d/', decorateReply: false, preCompressed: true, index: ['index.html'], serveDotFiles: false,
      etag: false, lastModified: false,
      setHeaders(reply, pfad) {
        if (/\.[0-9a-f]{12}(\.[a-z0-9]+)+$/.test(pfad)) reply.header('Cache-Control', 'public, max-age=31536000, immutable')
        else reply.header('Cache-Control', 'no-cache')
      }
    })
  }
  return app
}
