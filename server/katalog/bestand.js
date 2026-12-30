// Kompakte Übersicht des Katalogs der Installation (mitgeliefert + Anpassungen) im Speicher, für Liste und Filter.
// Vor jeder Nutzung wird der Stand `katalog_stand` (zählt in derselben Transaktion wie jede Änderung) verglichen; weicht er ab,
// wird neu gelesen. So bleibt die Übersicht auch bei mehreren Containern und während eines Ladens aktuell.
import { readFile } from 'node:fs/promises'
import { anforderungen } from './regeln.js'
import { coachMerkmale, leichtereStufen, FIXPUNKT_TEXT } from '../../gemeinsam/coach/katalog.js'
import { geraeteMerkmale } from '../../gemeinsam/uebungsliste.js'

/** Felder, die ein Admin anpassen darf (oberste Ebene der Ausführung). */
export const ANPASSBAR = ['name', 'aliase', 'voraussetzung', 'start', 'dos', 'donts', 'wechselkriterium', 'stufen', 'level', 'technik', 'training']

export class Bestand {
  /** @param {import('pg').Pool} pool @param {{modelle?: string}} [opt] */
  constructor(pool, opt = {}) { this.pool = pool; this.opt = opt; this.zeilen = null; this.stand = null; this.laeuft = null; this.laeuftStand = null; this.animationen = new Map(); this.auflagen = {} }

  /** Nach einer Änderung im selben Prozess sofort neu lesen (der Stand der Datenbank sichert ohnehin ab). */
  ungueltig() { this.stand = null }

  async #standLesen() {
    const { rows: [r] } = await this.pool.query(`SELECT wert #>> '{}' AS stand FROM einstellung WHERE schluessel = 'katalog_stand'`)
    return r?.stand ?? '0'
  }

  async liste() { return (await this.listeMitStand()).zeilen }

  /**
   * Zeilen samt dem Stand, zu dem sie geladen wurden. Wer aus den Zeilen etwas unter dem Stand ablegt (Offline-Dateien), braucht
   * beides aus demselben Laden: `this.stand` kann nach dem Warten schon zu einem später gestarteten Laden gehören.
   */
  async listeMitStand() {
    const stand = await this.#standLesen()
    if (this.zeilen && this.stand === stand) return { zeilen: this.zeilen, stand }
    if (!this.laeuft || this.laeuftStand !== stand) {
      const p = this.#laden(stand).finally(() => { if (this.laeuft === p) this.laeuft = null })
      this.laeuft = p
      this.laeuftStand = stand
    }
    const p = this.laeuft
    return { zeilen: await p, stand }
  }

  async #laden(stand) {
    // jsonb_to_record in LATERAL: Die Ausführung (rund 35 KB, gepackt außerhalb der Zeile abgelegt) wird je Zeile einmal entpackt.
    // Mit k.daten->… in jeder Spalte entpackte PostgreSQL sie für jede Spalte neu (rund 35-mal; 1,6 s statt 0,1 s).
    const { rows } = await this.pool.query(`
      SELECT k.id, COALESCE(a.daten->>'name', d.name) AS name,
             d.ordnung->>'grund_id' AS grund_id, d.ordnung->>'grunduebung' AS grunduebung,
             d.ordnung->>'bereich' AS bereich, d.ordnung->>'variante' AS variante,
             d.ordnung->>'liste' AS liste, COALESCE(a.daten->'aliase', d.aliase) AS aliase,
             COALESCE((a.daten->>'level')::int, d.level::int) AS level,
             COALESCE((a.daten->>'technik')::int, d.technik::int) AS technik,
             d.umgebung->>'geraet' AS geraet, d.umgebung->>'keller' AS keller, d.umgebung->>'garten' AS garten,
             d.umgebung->'ort_moeglich' AS ort_moeglich,
             d.umgebung->'kraftstation' AS kraftstation, d.umgebung->'sprossenwand' AS sprossenwand,
             d.umgebung->'band' AS band, d.umgebung->'bank' AS bank,
             d.muskeln->'primaer' AS mp, d.muskeln->'sekundaer' AS ms,
             d.seite, k.version_geaendert AS version, k.im_image,
             d.art, d.belastungsart, d.muskeln->'stabilisierend' AS mst,
             COALESCE(a.daten->'training', d.training) AS training, d.verbindungen,
             d.sicherheit->>'pruefung' AS pruefung, d.ordnung->>'varianten_id' AS varianten_id,
             jsonb_build_object('auflagen', d.sicherheit->'einsatz'->'auflagen', 'ausschluss_filter', d.sicherheit->'einsatz'->'ausschluss_filter',
               'vorher_klaeren_filter', d.sicherheit->'einsatz'->'vorher_klaeren_filter', 'grund', d.sicherheit->'einsatz'->'grund',
               'klasse', d.sicherheit->'einsatz'->'klasse') AS einsatz,
             d.belastung, d.dosierung, d.vergleichsgruppe,
             d.bouldern->>'nutzen' AS bouldern_nutzen,
             COALESCE(a.ausgeblendet, false) AS ausgeblendet, (a.daten IS NOT NULL AND a.daten <> '{}'::jsonb) AS angepasst,
             EXISTS (SELECT 1 FROM katalog_konflikt c WHERE c.uebung_id = k.id AND c.entschieden_am IS NULL) AS konflikt
        FROM katalog_uebung k
       CROSS JOIN LATERAL jsonb_to_record(k.daten) AS d(name text, level text, technik text, seite text, art text, belastungsart text,
               ordnung jsonb, umgebung jsonb, muskeln jsonb, training jsonb, verbindungen jsonb, sicherheit jsonb, belastung jsonb,
               dosierung jsonb, vergleichsgruppe jsonb, bouldern jsonb, aliase jsonb)
        LEFT JOIN katalog_anpassung a ON a.uebung_id = k.id
       ORDER BY (d.ordnung->>'reihenfolge')::int NULLS LAST, k.id`)
    await this.#animationenLaden()
    // Texte der Auflagen aus dem Katalog (je Kennung ein fester Text, Verfahren Abschnitt 2) für App und Bestätigung.
    const auflagen = {}
    for (const r of rows) for (const a of Array.isArray(r.einsatz?.auflagen) ? r.einsatz.auflagen : []) {
      if (typeof a?.kennung === 'string' && /^A-[A-Z]{2,20}$/.test(a.kennung) && typeof a.text === 'string' && !auflagen[a.kennung]) auflagen[a.kennung] = a.text.slice(0, 600)
    }
    // Die geführte Stange als Fixpunkt trägt im Katalog keine eigene Auflage; der Coach verlangt die Bestätigung trotzdem.
    auflagen['A-FIXPUNKT'] ??= FIXPUNKT_TEXT
    const zeilen = rows.map(r => {
      const { alternativen, bankZusatz } = anforderungen({
        id: r.id,
        umgebung: { geraet: r.geraet, kraftstation: r.kraftstation, sprossenwand: r.sprossenwand, band: r.band, bank: r.bank }
      })
      return {
        id: r.id, name: r.name, grund_id: r.grund_id, grunduebung: r.grunduebung, bereich: r.bereich, variante: r.variante,
        aliase: Array.isArray(r.aliase) ? r.aliase.filter(x => typeof x === 'string').slice(0, 20) : [],
        liste: r.liste, level: r.level, technik: r.technik, geraet: r.geraet, keller: r.keller, garten: r.garten,
        ort_moeglich: Array.isArray(r.ort_moeglich) ? r.ort_moeglich : null, alternativen, bank_zusatz: bankZusatz,
        muskeln_primaer: r.mp || [], muskeln_sekundaer: r.ms || [], seite: r.seite, version: r.version,
        im_image: r.im_image, ausgeblendet: r.ausgeblendet, angepasst: r.angepasst, konflikt: r.konflikt,
        animation: this.animationen.get(r.id) ?? this.animationen.get(r.grund_id) ?? null, varianten_id: r.varianten_id,
        coach: coachMerkmale({
          id: r.id, art: r.art, belastungsart: r.belastungsart, seite: r.seite, muskeln: { primaer: r.mp || [], sekundaer: r.ms || [], stabilisierend: r.mst || [] },
          umgebung: { geraet: r.geraet, kraftstation: r.kraftstation }, training: r.training, verbindungen: r.verbindungen, sicherheit: { pruefung: r.pruefung, einsatz: r.einsatz },
          belastung: r.belastung, dosierung: r.dosierung, vergleichsgruppe: r.vergleichsgruppe, bouldern: { nutzen: r.bouldern_nutzen }
        }),
        funktionen: geraeteMerkmale(alternativen, bankZusatz)
      }
    })
    // Leichtere Stufen (Umkehrung der Lernschritte) für die Fortsetzung nach „Zu schwer“.
    const leichter = leichtereStufen(zeilen)
    for (const z of zeilen) z.coach.leichter = leichter.get(z.id) || []
    // Der Stand wurde vor dem Lesen bestimmt: die Zeilen sind mindestens so neu. Ein späterer Stand lädt beim nächsten Aufruf neu.
    if (this.stand === null || Number(stand) >= Number(this.stand)) { this.zeilen = zeilen; this.stand = stand; this.auflagen = auflagen }
    return zeilen
  }

  /**
   * animationen.json aus dem Modell-Paket: [{id, katalog, atmung, bezug}] → Katalog-ID (UEB oder GRU) → {id, genau, atmung, bezug}.
   * atmung ist die Ausführung, deren Phasen der Atemhinweis zeigt; bei bezug 'ausfuehrung' zeigt die Animation genau sie.
   */
  async #animationenLaden() {
    this.animationen = new Map()
    if (!this.opt.modelle) return
    let liste
    try { liste = JSON.parse(await readFile(this.opt.modelle + '/animationen.json', 'utf8')) } catch { return }
    if (!Array.isArray(liste)) return
    for (const a of liste) {
      if (typeof a?.id !== 'string' || !/^[a-z0-9_]{1,40}$/.test(a.id) || typeof a.katalog !== 'string') continue
      const atmung = typeof a.atmung === 'string' && /^UEB-\d{6}(-A\d{2})?$/.test(a.atmung) && ['genau', 'ausfuehrung', 'aehnlich'].includes(a.bezug)
        ? { atmung: a.atmung, bezug: a.bezug } : {}
      if (!this.animationen.has(a.katalog)) this.animationen.set(a.katalog, { id: a.id, genau: /^UEB-/.test(a.katalog), ...atmung })
      if (atmung.bezug === 'ausfuehrung' && !this.animationen.has(atmung.atmung)) this.animationen.set(atmung.atmung, { id: a.id, genau: true, ...atmung })
    }
  }
}
