// Daten für das Training ohne Netz (Konzept Abschnitte 6 und 7): Übersicht des Katalogs der Installation und Blöcke zu
// 50 Ausführungen mit Prüfsumme im Namen (unveränderlich, der Service Worker hält sie), dazu die persönliche Bewertung
// (welche Übungen mit der eigenen Geräteauswahl gehen) und die Dateien der 3D-Ansicht je Animation zum Vorabladen.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import { Fehler } from '../hilfen.js'
import { grosseAntwort } from '../anmeldeschutz.js'
import { bewertungLesen, statusJeOrt } from './katalog.js'
import { MESSWERTE } from './abgleich.js'
import { eigeneBewerten, sichtbareEigene } from './eigene.js'
import { bedarfJeOrt } from './coach.js'
import { einzelquelle } from '../../gemeinsam/quelle.js'
import { aufbauAus } from '../../gemeinsam/aufbau.js'

const BLOCK = 50
const gruppeVon = (id) => Math.floor(Math.max(0, Number(/^UEB-(\d{6})/.exec(id)?.[1] || 1) - 1) / BLOCK) % 1000
const packen = promisify(gzip)
const kurz = (b) => createHash('sha256').update(b).digest('hex').slice(0, 12)

/** Felder einer Ausführung, die die App anzeigt (Fundstelle nur bei eigenem Beitrag der Quelle; ohne Herkunft, Modellbeschreibung, Prüfvermerke). */
export function fuerApp(id, d, version) {
  const o = d.ordnung || {}
  const aufbau = aufbauAus(d.umgebung)
  return {
    id, name: d.name, version,
    // Einordnung und Fundstelle nur bei eigenem Beitrag der Quelle (Einzelquelle auf der Übungsseite, auch ohne Netz; Review P5)
    ordnung: { grund_id: o.grund_id ?? null, grunduebung: o.grunduebung ?? null, variante: o.variante ?? null, bereich: o.bereich ?? null, ...(einzelquelle(d) ? { zuordnung: o.zuordnung } : {}) },
    ...(einzelquelle(d) ? { quelle: Object.fromEntries(['titel', 'urheber', 'ausgabe', 'originalname', 'stelle', 'kapitel', 'druckseite', 'pdf_von', 'url'].filter(k => d.quelle[k] != null).map(k => [k, d.quelle[k]])) } : {}),
    level: d.level ?? null, technik: d.technik ?? null, seite: d.seite ?? null,
    muskeln: { primaer: d.muskeln?.primaer || [], sekundaer: d.muskeln?.sekundaer || [] },
    voraussetzung: d.voraussetzung ?? null, umgebung: { platz: d.umgebung?.platz ?? null }, ...(aufbau ? { aufbau } : {}),
    start: d.start ?? null,
    phasen: Array.isArray(d.phasen) ? d.phasen.map(p => ({ nr: p.nr, phase: p.phase, bewegung: p.bewegung, tempo: p.tempo ?? null, atmung: p.atmung ?? null })) : [],
    dos: d.dos || [], donts: d.donts || [], stufen: d.stufen || [], wechselkriterium: d.wechselkriterium ?? null,
    sicherheit: { abbruch: d.sicherheit?.abbruch ?? null, allgemein: d.sicherheit?.allgemein ?? null, pruefung: d.sicherheit?.pruefung ?? null, einsatz: einsatzFuerApp(d.sicherheit?.einsatz) },
    dosierung: d.dosierung ?? null,
    training: d.training ?? null
  }
}

/** Angaben der fachlichen Prüfung für die Anzeige (geprüft, mit Belegen; Verfahren Abschnitt 2). */
export function einsatzFuerApp(e) {
  if (!e || typeof e !== 'object') return null
  const felder = ['ergebnis', 'art', 'datum', 'katalogversion', 'verfahren', 'klasse', 'einsatzbereich', 'voraussetzungen', 'ausschluss', 'ausschluss_filter', 'vorher_klaeren_filter', 'warnzeichen', 'auflagen', 'grund', 'belege']
  return Object.fromEntries(felder.map(k => [k, e[k] ?? null]))
}

/** Offline-Dateien des Katalogs je Stand im Speicher (Name → {roh, gz}). */
class Dateien {
  constructor(pool, bestand) { this.pool = pool; this.bestand = bestand; this.stand = null; this.laeuft = null; this.inhalt = null; this.zu = false }

  /** Beim Herunterfahren: Der laufende Bau hört nach dem nächsten Block auf, bevor die Verbindungen zur Datenbank schließen. */
  async schliessen() { this.zu = true; await this.laeuft?.catch(() => {}) }

  async aktuell() {
    const { zeilen, stand } = await this.bestand.listeMitStand()
    if (this.inhalt && this.stand === stand) return this.inhalt
    if (!this.laeuft || this.laeuftStand !== stand) {
      const p = this.#bauen(zeilen, stand).finally(() => { if (this.laeuft === p) this.laeuft = null })
      this.laeuft = p; this.laeuftStand = stand
    }
    return this.laeuft
  }

  async #bauen(zeilen, stand) {
    const sichtbar = zeilen.filter(z => z.im_image && !z.ausgeblendet)
    const dateien = new Map()
    const ablegen = async (name, wert) => {
      const roh = Buffer.from(JSON.stringify(wert))
      const datei = `${name}.${kurz(roh)}.json`
      dateien.set(datei, { roh, gz: await packen(roh, { level: 9 }) })
      return datei
    }
    // Block für Block lesen und im Thread-Pool packen: Alle Ausführungen auf einmal (46 MB) hielten den Server rund 0,2 s an und
    // belegten 300 MB. Ändert sich der Katalog dazwischen, gehört das zu einem späteren Stand, und der nächste Abruf baut neu.
    // Die Gruppe ergibt sich aus der Nummer der Übung, nicht aus ihrer Stelle in der Liste: Eine ein- oder ausgeblendete Übung ändert so nur
    // ihren eigenen Block, und die Geräte laden nicht alle folgenden neu.
    const bloecke = [], stelle = new Map(), gruppen = new Map()
    for (const z of sichtbar) { const g = gruppeVon(z.id); if (!gruppen.has(g)) gruppen.set(g, []); gruppen.get(g).push(z.id) }
    for (const [g, ids] of [...gruppen].sort((a, b) => a[0] - b[0])) {
      if (this.zu) throw new Error('Der Server fährt herunter')
      const { rows } = await this.pool.query(
        `SELECT k.id, k.daten || COALESCE(a.daten, '{}'::jsonb) AS daten, k.version_geaendert FROM katalog_uebung k
           LEFT JOIN katalog_anpassung a ON a.uebung_id = k.id WHERE k.id = ANY($1)`, [ids])
      const voll = new Map(rows.map(r => [r.id, r]))
      const teil = ids.map(id => { const r = voll.get(id); return r ? fuerApp(id, r.daten, r.version_geaendert) : null }).filter(Boolean)
      stelle.set(g, bloecke.length)
      bloecke.push(await ablegen('block_' + String(g).padStart(3, '0'), teil))
    }
    const uebersicht = sichtbar.map((z) => ({
      id: z.id, name: z.name, grund_id: z.grund_id, grunduebung: z.grunduebung, variante: z.variante, bereich: z.bereich, ...(z.aliase?.length ? { aliase: z.aliase } : {}),
      level: z.level, technik: z.technik, geraet: z.geraet, funktionen: z.funktionen, muskeln_primaer: z.muskeln_primaer, muskeln_sekundaer: z.muskeln_sekundaer,
      animation: z.animation, version: z.version, block: stelle.get(gruppeVon(z.id)), varianten_id: z.varianten_id, liste: z.liste,
      // Merkmale des Coachs seit Schritt 3e unter neuem Namen: ein alter App-Stand im Cache kennt Prüfung, Auflagen und Filter
      // nicht und würde ohne Netz sonst nicht freigegebene Ausführungen vorschlagen; so plant er gar nicht auf dem Gerät.
      merkmale: z.coach
    }))
    // Merkmale aller übrigen Ausführungen (ausgeblendet oder nicht mehr im Image): der Coach auf dem Gerät rechnet frühere
    // Belastungen damit wie der Server (coachUebersicht); wählbar sind sie nicht. Ohne Namen: Die App zeigt sie nirgends an.
    const weitere = zeilen.filter(z => !(z.im_image && !z.ausgeblendet) && z.coach).map(z => ({ id: z.id, grund_id: z.grund_id, level: z.level, ...(z.im_image ? {} : { entfallen: true }), merkmale: z.coach }))
    const inhalt = { stand, dateien, bloecke, sichtbar, uebersicht: await ablegen('uebersicht', { stand, bloecke, uebungen: uebersicht, weitere }) }
    if (this.stand === null || Number(stand) >= Number(this.stand)) { this.inhalt = inhalt; this.stand = stand }
    return inhalt
  }
}

/** Dateien der 3D-Ansicht für die Offline-Nutzung aus offline.json des Modell-Pakets (werkzeuge/modelle-paket.mjs). */
async function dreiDLesen(ordner) {
  let j
  try { j = JSON.parse(await readFile(ordner + '/offline.json', 'utf8')) } catch { return null }
  const pfad = (p) => typeof p === 'string' && /^[A-Za-z0-9_][A-Za-z0-9_.\-/]{0,200}$/.test(p) && !p.includes('..') && !p.includes('//')
  const liste = (l) => Array.isArray(l) ? [...new Set(l.filter(pfad))].slice(0, 400).map(p => '/3d/' + p) : []
  const animationen = {}
  for (const [id, l] of Object.entries(j?.animationen || {})) if (/^[a-z0-9_]{1,40}$/.test(id)) animationen[id] = liste(l)
  return { kern: liste(j?.kern), animationen }
}

export default async function (app) {
  const { pool } = app
  const dateien = new Dateien(pool, app.katalogBestand)
  // Gleich nach dem Start bauen, nicht erst bei der ersten Anfrage: Nach einem Update wartete sonst, wer die App zuerst öffnet.
  app.addHook('onListen', () => { dateien.aktuell().catch(err => { if (!dateien.zu) app.log.warn({ err }, 'Offline-Dateien nach dem Start nicht gebaut; der nächste Abruf versucht es') }) })
  app.addHook('onClose', () => dateien.schliessen())
  let dreiD
  const dreiDHolen = () => (dreiD ??= dreiDLesen(app.e.modelleOrdner))

  app.get('/offline', {
    config: { packen: true, rateLimit: { max: 120, timeWindow: '1 minute' } },
    schema: { response: { 200: { type: 'object', properties: {
      katalog: { type: 'object', properties: { stand: { type: 'string' }, version: { type: ['string', 'null'] }, uebersicht: { type: 'string' }, bloecke: { type: 'array', items: { type: 'string' } } } },
      verfuegbar: { type: 'array', items: { type: 'string' } },
      verfuegbar_je_ort: { type: 'object', additionalProperties: { type: 'array', items: { type: 'string' } } },
      nicht_gewaehlt: { type: 'array', items: { type: 'string' } },
      orte: { type: 'array', items: { type: 'object', properties: { id: { type: ['string', 'null'] }, name: { type: 'string' } } } },
      messarten: { type: 'object', additionalProperties: { type: 'string' } },
      // Paket E1: Geräte und Bedarf je Ort für „Heute nicht verfügbar“ ohne Netz (coach.js: bedarfJeOrt)
      heute_geraete: { type: 'object', properties: {
        geraete: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, ort_id: { type: ['string', 'null'] } } } },
        je: { type: 'object', additionalProperties: { type: 'object', properties: {
          anbieter: { type: 'object', additionalProperties: { type: 'array', items: { type: 'string' } } },
          alternativen: { type: 'array', items: { type: 'array', items: { type: 'string' } } },
          uebungen: { type: 'object', additionalProperties: { type: 'array', items: { type: 'integer' } } } } } } } },
      dreid: { type: ['object', 'null'], properties: { kern: { type: 'array', items: { type: 'string' } }, animationen: { type: 'object', additionalProperties: { type: 'array', items: { type: 'string' } } } } },
      eigene: { type: 'object', properties: {
        uebungen: { type: 'array', items: { type: 'object', properties: {
          id: { type: 'string' }, name: { type: 'string' }, status: { type: 'string' }, mein: { type: 'boolean' }, version: { type: 'integer' },
          daten: { type: 'object', additionalProperties: true }, muskeln_primaer: { type: 'array', items: { type: 'string' } },
          muskeln_sekundaer: { type: 'array', items: { type: 'string' } }, funktionen: { type: 'array', items: { type: 'string' } }, orte: { type: 'array', items: { type: 'string' } } } } },
        verfuegbar: { type: 'array', items: { type: 'string' } }, nicht_gewaehlt: { type: 'array', items: { type: 'string' } },
        verfuegbar_je_ort: { type: 'object', additionalProperties: { type: 'array', items: { type: 'string' } } } } }
    } } } }
  }, grosseAntwort(async (req) => {
    const d = await dateien.aktuell()
    const { orte, je } = await bewertungLesen(pool, req.benutzer.id)
    const verfuegbar = [], nichtGewaehlt = []
    const jeOrt = Object.fromEntries(orte.filter(o => o.id).map(o => [o.id, []]))
    for (const z of d.sichtbar) {
      const { liste, best } = statusJeOrt(z, orte, je)
      if (best.status === 'verfuegbar') verfuegbar.push(z.id)
      else if (best.status === 'nicht_gewaehlt') nichtGewaehlt.push(z.id)
      // Je Ort für den Coach ohne Netz (Vorschlag für einen bestimmten Ort).
      for (const o of liste) if (o.ort_id && o.status === 'verfuegbar' && jeOrt[o.ort_id]) jeOrt[o.ort_id].push(z.id)
    }
    // Eigene Übungen (die eigenen und alle freigegebenen) mit Bewertung; ohne Netz ergänzt die App ihre eigenen aus IndexedDB.
    const eigene = { uebungen: [], verfuegbar: [], nicht_gewaehlt: [], verfuegbar_je_ort: Object.fromEntries(Object.keys(jeOrt).map(k => [k, []])) }
    for (const x of eigeneBewerten(await sichtbareEigene(pool, req.benutzer.id), req.benutzer.id, orte, je)) {
      const r = x.zeile
      eigene.uebungen.push({ id: r.id, name: r.name, status: r.status, mein: x.uebersicht.mein, version: r.version, daten: r.daten, muskeln_primaer: r.muskeln_primaer,
        muskeln_sekundaer: r.muskeln_sekundaer, funktionen: r.funktionen, orte: r.orte })
      if (x.best.status === 'verfuegbar') eigene.verfuegbar.push(r.id)
      else if (x.best.status === 'nicht_gewaehlt') eigene.nicht_gewaehlt.push(r.id)
      for (const o of x.liste) if (o.ort_id && o.status === 'verfuegbar' && eigene.verfuegbar_je_ort[o.ort_id]) eigene.verfuegbar_je_ort[o.ort_id].push(r.id)
    }
    const { rows: [e] } = await pool.query(`SELECT wert FROM einstellung WHERE schluessel = 'katalog'`)
    const pre = '/api/v1/offline/katalog/'
    return {
      katalog: { stand: String(d.stand), version: e?.wert.version ?? null, uebersicht: pre + d.uebersicht, bloecke: d.bloecke.map(b => pre + b) },
      verfuegbar, verfuegbar_je_ort: jeOrt, nicht_gewaehlt: nichtGewaehlt, orte: orte.filter(o => o.id).map(o => ({ id: o.id, name: o.name })), messarten: MESSWERTE,
      heute_geraete: await bedarfJeOrt(pool, req.benutzer.id, d.sichtbar, orte),
      dreid: await dreiDHolen(), eigene
    }
  }))

  app.get('/offline/katalog/:datei', {
    schema: { params: { type: 'object', required: ['datei'], properties: { datei: { type: 'string', pattern: '^(uebersicht|block_[0-9]{3})\\.[0-9a-f]{12}\\.json$' } } } }
  }, async (req, reply) => {
    const d = await dateien.aktuell()
    const f = d.dateien.get(req.params.datei)
    if (!f) throw new Fehler(404, 'fehler.unbekannt')
    reply.header('Cache-Control', 'private, max-age=31536000, immutable').header('Vary', 'Accept-Encoding').type('application/json; charset=utf-8')
    if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) return reply.header('Content-Encoding', 'gzip').send(f.gz)
    return reply.send(f.roh)
  })
}
