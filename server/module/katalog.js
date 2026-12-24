// Katalog der Installation: Übungsliste mit Filtern (Geräteauswahl, Ort, Muskeln), Einzelansicht,
// Anpassungen und Ausblendungen der Admins, Konflikte nach einem Update.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { transaktion } from '../db.js'
import { Fehler } from '../hilfen.js'
import { bewerten, FUNKTIONEN, STATUS } from '../katalog/regeln.js'
import { ANPASSBAR } from '../katalog/bestand.js'
import { SPERRE } from '../katalog/import.js'
import { funktionenJeOrt } from './geraete.js'
import { protokoll } from './sitzung.js'
import { eigeneBewerten, sichtbareEigene } from './eigene.js'
import { OHNE_GERAET, passt, RICHTUNGEN, SORTIERUNGEN, sortieren } from '../../gemeinsam/uebungsliste.js'

const UEB_ID = { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: '^UEB-[0-9]{6}(-A[0-9]+)?$' } } }
const MUSKEL = { type: 'string', pattern: '^[a-z_]{2,40}$' }
const STUFEN_LISTE = { type: 'string', pattern: '^[1-5](,[1-5]){0,4}$', description: 'eine oder mehrere Stufen von 1 bis 5, mit Komma getrennt' }
const TEXTLISTE = { type: 'array', maxItems: 30, items: { type: 'string', minLength: 1, maxLength: 500 } }
const ANPASSUNG_DATEN = {
  type: 'object', additionalProperties: false, properties: {
    name: { type: 'string', minLength: 1, maxLength: 120, pattern: '\\S' }, aliase: TEXTLISTE,
    voraussetzung: { type: 'string', maxLength: 1000 }, start: { type: 'string', maxLength: 2000 },
    dos: TEXTLISTE, donts: TEXTLISTE, stufen: TEXTLISTE, wechselkriterium: { type: 'string', maxLength: 2000 },
    level: { type: 'integer', minimum: 1, maximum: 5 }, technik: { type: 'integer', minimum: 1, maximum: 5 },
    training: { type: 'object', maxProperties: 12, additionalProperties: { type: ['string', 'null'], maxLength: 1000 } }
  }
}
const ORT_STATUS = { type: 'object', properties: { ort_id: { type: ['string', 'null'] }, status: { type: 'string' }, aufbau: { type: 'boolean' }, fehlt: { type: 'array', items: { type: 'string' } } } }
const ANIMATION = { type: ['object', 'null'], properties: { id: { type: 'string' }, genau: { type: 'boolean' }, atmung: { type: 'string' }, bezug: { type: 'string' } } }
const ZEILE = {
  type: 'object', properties: {
    id: { type: 'string' }, name: { type: 'string' }, grund_id: { type: ['string', 'null'] }, grunduebung: { type: ['string', 'null'] },
    bereich: { type: ['string', 'null'] }, variante: { type: ['string', 'null'] }, level: { type: ['integer', 'null'] }, technik: { type: ['integer', 'null'] },
    geraet: { type: ['string', 'null'] }, funktionen: { type: 'array', items: { type: 'string' } }, seite: { type: ['string', 'null'] }, muskeln_primaer: { type: 'array', items: { type: 'string' } },
    muskeln_sekundaer: { type: 'array', items: { type: 'string' } }, status: { type: 'string' }, aufbau: { type: 'boolean' },
    orte: { type: 'array', items: ORT_STATUS }, animation: ANIMATION,
    aliase: { type: 'array', items: { type: 'string' } }, // Nebennamen, nur wenn es welche gibt: Die App sucht selbst in der ganzen Liste
    ausgeblendet: { type: 'boolean' }, angepasst: { type: 'boolean' }, konflikt: { type: 'boolean' },
    eigene: { type: ['object', 'null'], properties: { status: { type: 'string' }, mein: { type: 'boolean' } } }
  }
}
const ORT_KURZ = { type: 'object', properties: { id: { type: ['string', 'null'] }, name: { type: 'string' } } }

/** Ohne eingerichteten Ort wird gegen einen gedachten Ort „drinnen“ ohne Geräte bewertet. */
const OHNE_ORT = { id: null, name: '', art: 'drinnen', katalog_ort: null }

export async function bewertungLesen(pool, benutzerId) {
  const { rows } = await pool.query(`SELECT id, name, art, katalog_ort FROM ort ORDER BY reihenfolge, (art = 'draussen'), name`)
  return { orte: rows.length ? rows : [OHNE_ORT], je: await funktionenJeOrt(pool, benutzerId) }
}

export function statusJeOrt(u, orte, je) {
  const liste = orte.map(o => ({ ort_id: o.id, ...bewerten(u, o, je.get(o.id) ?? new Map()) }))
  const best = liste.reduce((a, b) => (STATUS.indexOf(b.status) < STATUS.indexOf(a.status) ? b : a))
  return { liste, best }
}

export default async function (app) {
  const { pool } = app
  const bestand = app.katalogBestand
  const admin = { recht: 'admin' }

  app.get('/katalog/stand', {
    schema: { response: { 200: { type: 'object', properties: {
      version: { type: ['string', 'null'] }, stand: { type: ['string', 'null'] }, anzahl: { type: 'integer' }, im_image: { type: 'integer' },
      ausgeblendet: { type: 'integer' }, angepasst: { type: 'integer' }, konflikte: { type: 'integer' } } } } }
  }, async () => {
    const { rows: [e] } = await pool.query(`SELECT wert FROM einstellung WHERE schluessel = 'katalog'`)
    const z = await bestand.liste(), da = z.filter(x => x.im_image) // nicht mehr mitgelieferte zählen nur noch zum Verlauf
    return {
      version: e?.wert.version ?? null, stand: e?.wert.stand ?? null, anzahl: z.length, im_image: da.length,
      ausgeblendet: da.filter(x => x.ausgeblendet).length, angepasst: da.filter(x => x.angepasst).length, konflikte: da.filter(x => x.konflikt).length
    }
  })

  // Belege der fachlichen Prüfung (katalog/Belege.json aus Uebungskatalog/11_Fachliche_Pruefung; fehlt die Datei, bleibt es leer).
  let belege = null, belegeStand = null
  const belegeLesen = async () => {
    // Neu lesen, wenn sich der Katalogstand geändert hat (Update ohne Neustart).
    if (belegeStand !== bestand.stand) { belege = null; belegeStand = bestand.stand }
    return (belege ??= readFile(join(app.e.katalogOrdner, 'Belege.json'), 'utf8').then(x => {
    const j = JSON.parse(x)?.belege || {}
    return Object.fromEntries(Object.entries(j).filter(([k, v]) => /^[A-Z0-9-]{2,40}$/.test(k) && typeof v?.titel === 'string')
      .map(([k, v]) => [k, { titel: v.titel.slice(0, 300), url: typeof v.url === 'string' && /^https:\/\//.test(v.url) ? v.url : '' }]))
  }).catch(() => ({})))
  }

  // Begriffe für Filter und Anzeige: Muskeln, Bereiche, Gerätewerte, Funktionen.
  app.get('/katalog/begriffe', {
    config: { packen: true },
    schema: { response: { 200: { type: 'object', properties: {
      muskeln: { type: 'object', additionalProperties: { type: 'string' } }, muskelkarte_ohne: { type: 'array', items: { type: 'string' } },
      geraete: { type: 'object', additionalProperties: { type: 'string' } }, funktionen: { type: 'object', additionalProperties: { type: 'string' } },
      bereiche: { type: 'array', items: { type: 'string' } }, funktionen_genutzt: { type: 'array', items: { type: 'string' } },
      beschwerden: { type: 'object', additionalProperties: { type: 'object', properties: { region: { type: 'string' }, beschwerde: { type: 'string' }, akut: { type: 'boolean' } } } },
      auflagen: { type: 'object', additionalProperties: { type: 'string' } },
      belege: { type: 'object', additionalProperties: { type: 'object', properties: { titel: { type: 'string' }, url: { type: 'string' } } } } } } } }
  }, async () => {
    const { rows } = await pool.query(`SELECT art, schluessel, wert FROM begriff WHERE art IN ('muskel', 'geraet', 'nicht_auf_muskelkarte', 'beschwerden')`)
    const waehlbar = (await bestand.liste()).filter(x => x.im_image && x.liste === 'Auswahl')
    return {
      // Schritt 3e: Beschwerdebegriffe für „Das soll ich berücksichtigen“, Texte der Auflagen und Belege der fachlichen Prüfung
      beschwerden: Object.fromEntries(rows.filter(r => r.art === 'beschwerden' && /^B-[A-Z]{1,3}$/.test(r.schluessel))
        .map(r => [r.schluessel, { region: String(r.wert?.region ?? ''), beschwerde: String(r.wert?.beschwerde ?? r.schluessel), akut: r.wert?.verlauf === 'akut' }])),
      auflagen: bestand.auflagen || {},
      belege: await belegeLesen(),
      muskeln: Object.fromEntries(rows.filter(r => r.art === 'muskel').map(r => [r.schluessel, String(r.wert)])),
      muskelkarte_ohne: rows.filter(r => r.art === 'nicht_auf_muskelkarte').map(r => String(r.wert)),
      geraete: Object.fromEntries(rows.filter(r => r.art === 'geraet').map(r => [r.schluessel, String(r.wert?.name ?? r.schluessel)])),
      funktionen: Object.fromEntries(Object.entries(FUNKTIONEN).map(([k, v]) => [k, v.name])),
      // Nur Bereiche und Gerätefunktionen, zu denen es wählbare Übungen gibt (Filter der Übungsliste)
      bereiche: [...new Set(waehlbar.map(x => x.bereich).filter(Boolean))],
      funktionen_genutzt: [OHNE_GERAET, ...Object.keys(FUNKTIONEN)].filter(f => waehlbar.some(x => x.funktionen.includes(f)))
    }
  })

  // Übungsliste. status=verfuegbar (Vorgabe): nur, was mit der eigenen Auswahl an mindestens einem Ort (oder am gewählten Ort) geht.
  app.get('/katalog/uebungen', {
    config: { packen: true },
    schema: {
      querystring: { type: 'object', additionalProperties: false, properties: {
        ort: { type: 'string', format: 'uuid' }, status: { enum: ['alle', ...STATUS] }, muskel: MUSKEL,
        rolle: { enum: ['primaer', 'beide'] }, bereich: { type: 'string', maxLength: 80 }, geraet: { type: 'string', pattern: '^[a-z0-9_]{1,40}$' },
        funktion: { enum: [OHNE_GERAET, ...Object.keys(FUNKTIONEN)] }, stufe: STUFEN_LISTE, technik: STUFEN_LISTE, animation: { enum: ['true', 'false'] },
        q: { type: 'string', maxLength: 80 }, sortierung: { enum: SORTIERUNGEN }, richtung: { enum: RICHTUNGEN }, ausgeblendete: { enum: ['true', 'false'] } } },
      response: { 200: { type: 'object', properties: { orte: { type: 'array', items: ORT_KURZ }, anzahl: { type: 'integer' }, uebungen: { type: 'array', items: ZEILE } } } }
    }
  }, async (req) => {
    const q = req.query
    const istAdmin = req.benutzer.rolle === 'admin'
    const { orte: alleOrte, je } = await bewertungLesen(pool, req.benutzer.id)
    let orte = alleOrte
    if (q.ort) { orte = alleOrte.filter(o => o.id === q.ort); if (!orte.length) throw new Fehler(404, 'ort.unbekannt') }
    const status = q.status ?? 'verfuegbar'
    const ergebnis = []
    for (const u of await bestand.liste()) {
      if (!u.im_image) continue
      if (u.ausgeblendet && !(istAdmin && q.ausgeblendete === 'true')) continue
      if (!passt(u, q)) continue
      const { liste, best } = statusJeOrt(u, orte, je)
      if (status !== 'alle' && best.status !== status) continue
      ergebnis.push({ ...u, aliase: u.aliase?.length ? u.aliase : undefined, status: best.status, aufbau: best.aufbau, orte: liste })
    }
    // Eigene Übungen (die eigenen und freigegebene) in der Reihenfolge des Katalogs am Ende; sie haben keinen Bereich und keinen Gerätewert des Katalogs.
    if (!q.bereich && !q.geraet) {
      for (const x of eigeneBewerten(await sichtbareEigene(pool, req.benutzer.id, { kurz: true }), req.benutzer.id, orte, je)) {
        const u = x.uebersicht
        if (!passt(u, q)) continue
        if (status !== 'alle' && x.best.status !== status) continue
        ergebnis.push({ ...u, aliase: u.aliase?.length ? u.aliase : undefined, seite: u.seite ?? null, status: x.best.status, aufbau: false, orte: x.liste,
          eigene: { status: x.zeile.status, mein: u.mein } })
      }
    }
    return { orte: alleOrte.map(o => ({ id: o.id, name: o.name })), anzahl: ergebnis.length, uebungen: sortieren(ergebnis, q.sortierung, q.richtung, q.q) }
  })

  app.get('/katalog/uebungen/:id', {
    config: { packen: true },
    schema: { params: UEB_ID, response: { 200: { type: 'object', properties: {
      uebung: { type: 'object', additionalProperties: true }, mitgeliefert: { type: ['object', 'null'], additionalProperties: true },
      anpassung: { type: ['object', 'null'], properties: { ausgeblendet: { type: 'boolean' }, daten: { type: 'object', additionalProperties: true }, geaendert_am: { type: 'string', format: 'date-time' } } },
      version: { type: ['string', 'null'] }, pruefsumme: { type: 'string' }, orte: { type: 'array', items: ORT_STATUS },
      animation: ANIMATION, konflikt: { type: 'boolean' }, ausgeblendet: { type: 'boolean' } } } } }
  }, async (req) => {
    const istAdmin = req.benutzer.rolle === 'admin'
    const { rows: [k] } = await pool.query(
      `SELECT k.daten, k.version_geaendert, k.pruefsumme, a.ausgeblendet, a.daten AS anpassung, a.geaendert_am
         FROM katalog_uebung k LEFT JOIN katalog_anpassung a ON a.uebung_id = k.id WHERE k.id = $1 AND k.im_image`, [req.params.id])
    if (!k || (k.ausgeblendet && !istAdmin)) throw new Fehler(404, 'katalog.unbekannt')
    const zeile = (await bestand.liste()).find(x => x.id === req.params.id)
    const { orte, je } = await bewertungLesen(pool, req.benutzer.id)
    return {
      uebung: { ...k.daten, ...(k.anpassung || {}) },
      mitgeliefert: istAdmin && k.anpassung ? k.daten : null,
      anpassung: istAdmin && k.anpassung ? { ausgeblendet: k.ausgeblendet, daten: k.anpassung, geaendert_am: k.geaendert_am } : null,
      version: k.version_geaendert, pruefsumme: k.pruefsumme,
      orte: zeile ? statusJeOrt(zeile, orte, je).liste : [], animation: zeile?.animation ?? null,
      konflikt: !!zeile?.konflikt, ausgeblendet: !!k.ausgeblendet
    }
  })

  // Anpassung setzen: daten ersetzt die bisherigen geänderten Felder vollständig ({} = keine Feldänderung).
  app.put('/katalog/anpassungen/:id', {
    config: admin,
    schema: { params: UEB_ID, body: { type: 'object', minProperties: 1, additionalProperties: false, properties: {
      ausgeblendet: { type: 'boolean' }, daten: ANPASSUNG_DATEN } } }
  }, async (req) => {
    const id = req.params.id
    await transaktion(pool, async (c) => {
      await c.query('SELECT pg_advisory_xact_lock_shared($1)', [SPERRE])
      const { rows: [k] } = await c.query('SELECT pruefsumme FROM katalog_uebung WHERE id = $1 AND im_image', [id])
      if (!k) throw new Fehler(404, 'katalog.unbekannt')
      if ((await c.query('SELECT 1 FROM katalog_konflikt WHERE uebung_id = $1 AND entschieden_am IS NULL', [id])).rowCount && req.body.daten)
        throw new Fehler(409, 'katalog.konflikt_offen')
      for (const f of Object.keys(req.body.daten || {})) if (!ANPASSBAR.includes(f)) throw new Fehler(400, 'fehler.eingabe')
      await c.query(`INSERT INTO katalog_anpassung (uebung_id, ausgeblendet, daten, basis_pruefsumme, geaendert_von) VALUES ($1, COALESCE($2, false), COALESCE($3, '{}'::jsonb), $4, $5)
        ON CONFLICT (uebung_id) DO UPDATE SET ausgeblendet = COALESCE($2, katalog_anpassung.ausgeblendet), daten = COALESCE($3, katalog_anpassung.daten),
          basis_pruefsumme = CASE WHEN $3 IS NULL THEN katalog_anpassung.basis_pruefsumme ELSE $4 END, geaendert_am = now(), geaendert_von = $5`,
      [id, req.body.ausgeblendet ?? null, req.body.daten ? JSON.stringify(req.body.daten) : null, k.pruefsumme, req.benutzer.id])
      await c.query(`DELETE FROM katalog_anpassung WHERE uebung_id = $1 AND NOT ausgeblendet AND daten = '{}'::jsonb`, [id])
      await protokoll(c, req.benutzer.id, 'katalog.angepasst', null, { uebung: id, ausgeblendet: req.body.ausgeblendet ?? null, felder: Object.keys(req.body.daten || {}) })
    })
    bestand.ungueltig()
    return { ok: true }
  })

  app.delete('/katalog/anpassungen/:id', { config: admin, schema: { params: UEB_ID } }, async (req, reply) => {
    await transaktion(pool, async (c) => {
      await c.query('SELECT pg_advisory_xact_lock_shared($1)', [SPERRE])
      const r = await c.query('DELETE FROM katalog_anpassung WHERE uebung_id = $1', [req.params.id])
      if (!r.rowCount) throw new Fehler(404, 'katalog.unbekannt')
      await c.query(`UPDATE katalog_konflikt SET entschieden_am = now(), entscheidung = 'neu', entschieden_von = $2 WHERE uebung_id = $1 AND entschieden_am IS NULL`,
        [req.params.id, req.benutzer.id])
      await protokoll(c, req.benutzer.id, 'katalog.anpassung_entfernt', null, { uebung: req.params.id })
    })
    bestand.ungueltig()
    reply.code(204)
  })

  // Offene Konflikte mit den anpassbaren Feldern beider mitgelieferten Fassungen und der Anpassung.
  app.get('/katalog/konflikte', {
    config: admin,
    schema: { response: { 200: { type: 'array', items: { type: 'object', properties: {
      id: { type: 'string' }, uebung_id: { type: 'string' }, katalog_version: { type: ['string', 'null'] }, erstellt_am: { type: 'string', format: 'date-time' },
      alt: { type: 'object', additionalProperties: true }, neu: { type: 'object', additionalProperties: true }, anpassung: { type: 'object', additionalProperties: true } } } } } }
  }, async () => {
    const { rows } = await pool.query(
      `SELECT c.id, c.uebung_id, c.katalog_version, c.erstellt_am, c.alt_daten, k.daten AS neu, a.daten AS anpassung
         FROM katalog_konflikt c JOIN katalog_uebung k ON k.id = c.uebung_id LEFT JOIN katalog_anpassung a ON a.uebung_id = c.uebung_id
        WHERE c.entschieden_am IS NULL AND k.im_image ORDER BY c.erstellt_am, c.uebung_id`)
    const nur = (d) => Object.fromEntries(ANPASSBAR.filter(f => d && f in d).map(f => [f, d[f]]))
    return rows.map(r => ({ id: r.id, uebung_id: r.uebung_id, katalog_version: r.katalog_version, erstellt_am: r.erstellt_am,
      alt: nur(r.alt_daten), neu: nur(r.neu), anpassung: r.anpassung || {} }))
  })

  // Wahl: „anpassung“ behält die Anpassung auf dem neuen Stand, „neu“ übernimmt die neue Fassung (Ausblendung bleibt).
  app.post('/katalog/konflikte/:id', {
    config: admin,
    schema: { params: { type: 'object', required: ['id'], properties: { id: { type: 'string', format: 'uuid' } } },
      body: { type: 'object', required: ['wahl'], additionalProperties: false, properties: { wahl: { enum: ['anpassung', 'neu'] } } } }
  }, async (req) => {
    await transaktion(pool, async (c) => {
      await c.query('SELECT pg_advisory_xact_lock_shared($1)', [SPERRE])
      const { rows: [k] } = await c.query(
        `SELECT c.uebung_id, u.pruefsumme FROM katalog_konflikt c JOIN katalog_uebung u ON u.id = c.uebung_id
          WHERE c.id = $1 AND c.entschieden_am IS NULL FOR UPDATE OF c`, [req.params.id])
      if (!k) throw new Fehler(404, 'katalog.konflikt_unbekannt')
      if (req.body.wahl === 'anpassung') await c.query('UPDATE katalog_anpassung SET basis_pruefsumme = $2 WHERE uebung_id = $1', [k.uebung_id, k.pruefsumme])
      else {
        await c.query(`UPDATE katalog_anpassung SET daten = '{}'::jsonb, basis_pruefsumme = $2 WHERE uebung_id = $1`, [k.uebung_id, k.pruefsumme])
        await c.query(`DELETE FROM katalog_anpassung WHERE uebung_id = $1 AND NOT ausgeblendet`, [k.uebung_id])
      }
      await c.query('UPDATE katalog_konflikt SET entschieden_am = now(), entscheidung = $2, entschieden_von = $3 WHERE id = $1', [req.params.id, req.body.wahl, req.benutzer.id])
      await protokoll(c, req.benutzer.id, 'katalog.konflikt', null, { uebung: k.uebung_id, wahl: req.body.wahl })
    })
    bestand.ungueltig()
    return { ok: true }
  })
}
