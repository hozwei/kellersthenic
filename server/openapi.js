// OpenAPI 3.1 aus den Schemas der Routen (Konzept A11, Etappe 6). Kein Plugin: Fastify meldet jede Route über den Hook
// onRoute samt Schema; OpenAPI 3.1 nimmt JSON Schema direkt auf (Spezifikation 3.1.1, „Schema Object“). Die Schemas der
// Routen sind dieselben, mit denen Fastify die Eingaben prüft, die Doku kann also nicht von der Prüfung abweichen.
// Der Server liefert das Dokument unter /api/v1/openapi.json, werkzeuge/openapi.mjs schreibt es nach docs/openapi.json.

import { DATEN_SCHEMAS } from './module/verbindung.js'

const PREFIX = '/api/v1'
const METHODEN = ['get', 'post', 'put', 'patch', 'delete']

/** Kurzbeschreibung je Bereich (erster Teil des Pfads). */
const BEREICHE = {
  gesundheit: 'Zustand des Servers', sicherungen: 'Sicherungen (Admins)', anmeldung: 'Anmeldung mit Name und Passwort', abmeldung: 'Abmelden',
  anmeldeoptionen: 'Anmeldewege', ich: 'Eigenes Konto und eigene Daten', benutzer: 'Benutzerverwaltung (Admins)', oidc: 'Anmeldung über OpenID Connect',
  orte: 'Orte des Gerätebestands', geraete: 'Gerätebestand', katalog: 'Übungskatalog', uebungen: 'Übungen', abgleich: 'Offline-Abgleich der App',
  offline: 'Dateien für das Training ohne Netz', coach: 'Coach', eigene: 'Eigene Übungen', export: 'Export als CSV und PDF',
  verbindungen: 'Verbindungen verwalten (Admins)', verbindung: 'Schnittstelle für verbundene Apps (Token)', messarten: 'Messarten', openapi: 'Diese Beschreibung'
}

/** Schema ohne Angaben, die nur Fastify oder Ajv verstehen; tiefe Kopie. */
function sauber(s) {
  if (Array.isArray(s)) return s.map(sauber)
  if (!s || typeof s !== 'object') return s
  return Object.fromEntries(Object.entries(s).filter(([k]) => !['$id'].includes(k)).map(([k, v]) => [k, sauber(v)]))
}

const FEHLER = { $ref: '#/components/schemas/Fehler' }
const antwortFehler = (text) => ({ description: text, content: { 'application/json': { schema: FEHLER } } })

/** @param {{method: string|string[], url: string, schema?: any, config?: any}[]} routen */
export function dokument(routen, version) {
  const paths = {}
  for (const r of routen) {
    if (!r.url.startsWith(PREFIX + '/')) continue
    const pfad = r.url.slice(PREFIX.length).replace(/:([A-Za-z_]+)/g, '{$1}')
    const recht = r.config?.recht ?? 'angemeldet'
    const s = r.schema || {}
    for (const m of [].concat(r.method).map(x => x.toLowerCase()).filter(x => METHODEN.includes(x))) {
      const bereich = pfad.split('/')[1]
      const op = {
        operationId: m + pfad.replace(/[{}]/g, '').split('/').filter(Boolean).map(x => x[0].toUpperCase() + x.slice(1).replace(/[^A-Za-z0-9]/g, '')).join(''),
        tags: [bereich], summary: s.summary || undefined, description: s.description || undefined, 'x-recht': recht
      }
      const parameter = []
      for (const [ort, quelle] of [['path', s.params], ['query', s.querystring]]) {
        for (const [name, schema] of Object.entries(quelle?.properties || {}))
          parameter.push({ name, in: ort, required: ort === 'path' || (quelle.required || []).includes(name), schema: sauber(schema) })
      }
      // Pfadparameter ohne Schema (z. B. :name bei Sicherungen ohne params) trotzdem nennen
      for (const [, name] of pfad.matchAll(/\{([A-Za-z_]+)\}/g)) if (!parameter.some(p => p.in === 'path' && p.name === name)) parameter.push({ name, in: 'path', required: true, schema: { type: 'string' } })
      if (parameter.length) op.parameters = parameter
      if (s.body) op.requestBody = { required: true, content: { 'application/json': { schema: sauber(s.body) } } }
      op.responses = {}
      for (const [code, schema] of Object.entries(s.response || {})) op.responses[code] = { description: code.startsWith('2') ? 'Erfolg' : 'Antwort', content: { 'application/json': { schema: sauber(schema) } } }
      if (!Object.keys(op.responses).length) op.responses[m === 'delete' ? '204' : '200'] = { description: 'Erfolg' }
      if (s.body || s.querystring || s.params) op.responses['400'] = antwortFehler('Eingabe ungültig')
      if (recht === 'verbindung') { op.security = [{ token: [] }]; op.responses['401'] = antwortFehler('Token fehlt, ist falsch oder die Verbindung ist aus'); op.responses['403'] = antwortFehler('Richtung der Verbindung erlaubt das nicht') }
      else if (recht === 'oeffentlich') op.security = []
      else { op.security = [{ sitzung: [] }]; op.responses['401'] = antwortFehler('Nicht angemeldet'); op.responses['403'] = antwortFehler(recht === 'admin' ? 'Nur für Admins' : 'Passwort muss erst geändert werden') }
      if (r.config?.rateLimit) op.responses['429'] = antwortFehler(`Zu viele Anfragen (höchstens ${r.config.rateLimit.max} je ${r.config.rateLimit.timeWindow})`)
      for (const k of Object.keys(op)) if (op[k] === undefined) delete op[k]
      ;(paths[pfad] ??= {})[m] = op
    }
  }
  const sortiert = Object.fromEntries(Object.keys(paths).sort().map(k => [k, paths[k]]))
  const tags = [...new Set(Object.values(sortiert).flatMap(p => Object.values(p).flatMap(o => o.tags)))].sort().map(name => ({ name, description: BEREICHE[name] || name }))
  return {
    openapi: '3.1.1',
    info: {
      title: 'Kellersthenic', version,
      description: 'Schnittstelle von Kellersthenic, der offenen Plattform für den Sport zuhause. Die App benutzt sie mit einer Sitzung (Cookie). '
        + 'Verbundene Apps (z. B. eine Ernährungs- und Gesundheits-App) benutzen nur die Pfade unter /verbindung mit einem Token. Doku: docs/de/schnittstelle.md',
      license: { name: 'MIT', identifier: 'MIT' }
    },
    servers: [{ url: PREFIX }],
    tags,
    paths: sortiert,
    components: {
      securitySchemes: {
        sitzung: { type: 'apiKey', in: 'cookie', name: '__Host-ks', description: 'Sitzung der App (bei http:// in der Entwicklung heißt das Cookie ks). Schreibende Anfragen brauchen zusätzlich den Kopf Origin mit der Adresse der Installation.' },
        token: { type: 'http', scheme: 'bearer', description: 'Token einer Verbindung (ksv_…), angelegt von einem Admin unter Verbindungen.' }
      },
      schemas: {
        Messwert: { ...sauber(DATEN_SCHEMAS.messwert), description: 'Feld daten eines Messwerts (Tabelle messwert). Die Einheit muss zur Messart passen, siehe messarten in GET /verbindung/ich. Ein Umfang (art umfang) braucht eine Messstelle (stelle), optional eine Seite; die früheren festen Arten umfang_* nimmt der Server weiter an und wandelt sie in umfang mit Messstelle. Körperdaten sind in der App ab Werk verborgen; die Verbindung liest und schreibt sie trotzdem.' },
        Sporttag: { ...sauber(DATEN_SCHEMAS.sporttag), description: 'Feld daten eines Sporttags (Tabelle sporttag): gemachter oder geplanter Sport an einem lokalen Tag.' },
        Fehler: { type: 'object', required: ['fehler', 'meldung'], properties: { fehler: { type: 'string', description: 'Sprachschlüssel, z. B. fehler.eingabe' }, meldung: { type: 'string' } } } }
    }
  }
}
