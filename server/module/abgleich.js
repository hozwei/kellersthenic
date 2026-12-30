// Offline-Abgleich (Konzept Abschnitt 6): ein Endpunkt für alle Daten, die die App offline ändert.
// Die App schickt ihren Ausgangskorb mit der letzten bekannten Änderungsnummer; der Server prüft je Eintrag Rechte und
// Schema, schreibt alles in einer Transaktion (je Eintrag ein Sicherungspunkt) und antwortet mit dem Ergebnis je Eintrag
// und allen Änderungen des Benutzers seit dieser Nummer. Dieselbe Änderung zweimal gesendet ändert nichts.
// Bei gleichzeitiger Änderung gewinnt die spätere Gerätezeit; die andere Fassung kommt in abgleich_konflikt.
import { transaktion } from '../db.js'
import { Fehler } from '../hilfen.js'
import { grosseAntwort, nacheinander } from '../anmeldeschutz.js'
import { protokoll } from './sitzung.js'
import { FUNKTIONEN } from '../../gemeinsam/coach/geraete.js'
import { ARTEN, SEITEN, ORTE } from '../../gemeinsam/coach/eigene.js'

const n = (s) => ({ ...s, type: [s.type, 'null'] })
const TEXT = (max) => ({ type: ['string', 'null'], maxLength: max })
const ZEIT = { type: 'string', format: 'date-time', maxLength: 40 }
const UUID = { type: 'string', format: 'uuid' }
const SOLL = {
  type: 'object', additionalProperties: false, properties: {
    saetze: { type: 'integer', minimum: 1, maximum: 20 }, wiederholungen: { type: 'integer', minimum: 0, maximum: 1000 },
    last_kg: { type: 'number', minimum: -500, maximum: 1000 }, dauer_s: { type: 'integer', minimum: 0, maximum: 86400 },
    // Schritt des Coachs auf die nächste Last (1.8): schwerer als zuletzt, die genaue Last trägt die Person ein
    last_ab: { type: 'number', minimum: 0, maximum: 1000 },
    pause_s: { type: 'integer', minimum: 0, maximum: 3600 }, strecke_m: { type: 'number', minimum: 0, maximum: 1000000 },
    seitenweise: { type: 'boolean' }, wdh_saetze: { type: 'array', minItems: 1, maxItems: 20, items: { type: 'integer', minimum: 0, maximum: 1000 } },
    // Schritt 3e: Dosierstufe aus dem Katalog (bestimmt die Belastungsklasse je Bereich) und Intervall (Hänge mit Entlastung)
    stufe: { enum: ['leicht', 'regulaer', 'hoch'] },
    intervall: { type: 'object', additionalProperties: false, required: ['haenge', 'entlastung_s'], properties: {
      haenge: { type: 'integer', minimum: 1, maximum: 50 }, entlastung_s: { type: 'integer', minimum: 0, maximum: 600 } } },
    // Paket A (0011): Aufbau am Drehboard (06_Grifftraining „Aufbau“): Seite des MonkeyTail, Griff dieser Seite, Neigung in Grad
    board_seite: { type: 'integer', minimum: 1, maximum: 4 }, griff: { type: 'string', pattern: '^[a-z0-9_]{1,40}$' },
    neigung_grad: { type: 'integer', minimum: 0, maximum: 90 }
  }
}
const DATUM = { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$', format: 'date' }
const MUSKELN = { type: 'array', maxItems: 20, uniqueItems: true, items: { type: 'string', pattern: '^[a-z_]{2,40}$' } }
const UEB = '(UEB-[0-9]{6}(-A[0-9]+)?)'
/** Kennung einer Ausführung des Katalogs, auch mit Zusatz (UEB-000985-A01). */
export const KATALOG_ID = '^UEB-[0-9]{6}(-A[0-9]+)?$'
const UUID_MUSTER = '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
/** Übung einer Einheit oder Vorlage: Katalog-ID oder ID einer eigenen Übung. */
const UEBUNG_ID = '^(UEB-[0-9]{6}(-A[0-9]+)?|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$'
const QUELLE_PASST = { katalog: new RegExp(KATALOG_ID), eigene: new RegExp(UUID_MUSTER) }
/** Gruppen der Körperdaten im Profil (Paket E2, 07_Entwicklung §4): Gewicht, Umfänge, weitere (Körperfett, Ruhepuls). */
export const MESSGRUPPEN = ['gewicht', 'umfang', 'weitere']
const LISTE_TEXT = (n, max) => ({ type: 'array', maxItems: n, items: { type: 'string', minLength: 1, maxLength: max, pattern: '\\S' } })
/** Felder einer eigenen Übung wie im Katalog (A9); Muskeln, Geräte und Orte stehen in eigenen Spalten. */
export const EIGENE_DATEN = {
  type: 'object', additionalProperties: false, properties: {
    art: { enum: Object.keys(ARTEN) }, seite: { enum: Object.keys(SEITEN) },
    // Sprache der Texte (Anforderung „Sprache der App“, Paket E2); fehlt sie, setzt der Server de
    sprache: { type: 'string', pattern: '^[a-z]{2,3}(-[A-Z]{2})?$' },
    level: { type: 'integer', minimum: 1, maximum: 5 }, technik: { type: 'integer', minimum: 1, maximum: 5 },
    aliase: LISTE_TEXT(10, 120), voraussetzung: { type: 'string', maxLength: 1000 }, start: { type: 'string', maxLength: 2000 },
    phasen: { type: 'array', maxItems: 12, items: { type: 'object', required: ['nr', 'phase'], additionalProperties: false, properties: {
      nr: { type: 'integer', minimum: 1, maximum: 12 }, phase: { type: 'string', minLength: 1, maxLength: 80, pattern: '\\S' },
      bewegung: { type: 'string', maxLength: 500 }, atmung: { type: 'string', maxLength: 200 }, tempo: { type: 'string', maxLength: 80 } } } },
    dos: LISTE_TEXT(20, 500), donts: LISTE_TEXT(20, 500), stufen: LISTE_TEXT(20, 500),
    wechselkriterium: { type: 'string', maxLength: 2000 }, abbruch: { type: 'string', maxLength: 1000 }, platz: { type: 'string', maxLength: 500 },
    training: { type: 'object', additionalProperties: false, properties: {
      saetze: { type: 'integer', minimum: 1, maximum: 20 }, wiederholungen: { type: 'integer', minimum: 0, maximum: 1000 },
      dauer_s: { type: 'integer', minimum: 0, maximum: 3600 }, pause_s: { type: 'integer', minimum: 0, maximum: 3600 }, hinweis: { type: 'string', maxLength: 500 } } }
  }
}
const BLOCK = {
  type: 'object', required: ['art'], additionalProperties: false, properties: {
    art: { enum: ['uebung', 'pause', 'hinweis'] },
    uebung_quelle: { enum: ['katalog', 'eigene', 'frei'] }, uebung_id: { type: 'string', pattern: UEBUNG_ID },
    name: { type: 'string', minLength: 1, maxLength: 120 }, soll: SOLL,
    dauer_s: { type: 'integer', minimum: 0, maximum: 3600 }, text: { type: 'string', maxLength: 500 }
  }
}

/**
 * Tabellen des Abgleichs in der Reihenfolge, in der sie geschrieben werden (Eltern vor Kindern).
 * spalten: Name → [Typ, JSON-Schema]; bezug: Spalte → eigene Tabelle (muss dem Benutzer gehören) oder 'ort'/'ausfuehrung';
 * kinder: beim Löschen mitlöschen (Grabsteine, damit andere Geräte es mitbekommen).
 */
export const TABELLEN = {
  profil: {
    festeId: 'benutzer',
    // Seit Migration 0006: ältere App-Stände senden diese Felder nicht; dann bleibt der Wert auf dem Server (neu: leer).
    optional: { beschwerden: [], auflagen: [], messwerte: [], hoehepunkte: {} },
    // Bei gleichzeitiger Änderung zweier Geräte gehen Beschwerden (Sicherheitsfilter des Coachs) nie verloren: vereinigen.
    vereinigen: ['beschwerden'],
    spalten: {
      geburtsjahr: ['int', n({ type: 'integer', minimum: 1900, maximum: 2100 })],
      groesse_cm: ['zahl', n({ type: 'number', minimum: 50, maximum: 250 })],
      erfahrung: ['text', { enum: ['neu', 'etwas', 'regelmaessig', 'erfahren', null] }],
      bouldern: ['bool', n({ type: 'boolean' })],
      einschraenkungen: ['liste', { type: 'array', maxItems: 40, uniqueItems: true, items: { type: 'string', pattern: '^[a-z_]{2,40}$' } }],
      // Schritt 3e: Beschwerdebegriffe des Katalogs und einmal bestätigte Auflagen der fachlichen Prüfung (Migration 0006)
      beschwerden: ['liste', { type: 'array', maxItems: 40, uniqueItems: true, items: { type: 'string', pattern: '^B-[A-Z]{1,3}$' } }],
      auflagen: ['liste', { type: 'array', maxItems: 20, uniqueItems: true, items: { type: 'string', pattern: '^A-[A-Z]{2,20}$' } }],
      notiz: ['text', TEXT(2000)],
      // Paket E2 (Migration 0013): sichtbare Gruppen der Körperdaten (ab Werk keine) und eigener Höhepunkt je Kalenderjahr
      messwerte: ['liste', { type: 'array', maxItems: 3, uniqueItems: true, items: { enum: MESSGRUPPEN } }],
      hoehepunkte: ['json', { type: 'object', maxProperties: 100, propertyNames: { pattern: '^[0-9]{4}$' }, additionalProperties: {
        // Gespeichert sind Art und Bezug; den Text erzeugt die Anzeige jedes Mal neu (gemeinsam/auswertung.js, hoehepunktAufloesen).
        // Nur der eigene Höhepunkt trägt Text.
        type: 'object', required: ['art'], additionalProperties: false, properties: {
          art: { enum: ['ziel', 'test', 'uebung', 'wiedereinstieg', 'eigener'] }, ref: { type: 'string', minLength: 1, maxLength: 200 },
          text: { type: 'string', minLength: 1, maxLength: 300, pattern: '\\S' } },
        if: { properties: { art: { const: 'eigener' } } }, then: { required: ['text'] }, else: { required: ['ref'] } } }]
    }
  },
  messwert: {
    // Paket E2 (Migration 0013): ältere App-Stände und verbundene Apps senden Stelle, Seite, Bedingung und Ausblenden nicht.
    optional: { stelle: null, seite: null, bedingung: null, ausgeblendet: false },
    spalten: {
      art: ['text', { type: 'string', pattern: '^[a-z_]{1,40}$' }], wert: ['zahl', { type: 'number', minimum: 0, maximum: 99999 }],
      einheit: ['text', { type: 'string', pattern: '^[a-z%/]{1,10}$' }], gemessen_am: ['zeit', ZEIT], notiz: ['text', TEXT(500)],
      stelle: ['text', n({ type: 'string', minLength: 1, maxLength: 60, pattern: '\\S' })], seite: ['text', { enum: ['links', 'rechts', null] }],
      bedingung: ['text', TEXT(120)], ausgeblendet: ['bool', { type: 'boolean' }]
    }
  },
  // Etappe 5 (Migration 0005): eigene Übung. Die App setzt nur privat oder eingereicht; freigegeben und abgelehnt, die
  // Begründung und den Prüfer setzt ein Admin (server/module/eigene.js). lesen: Spalten, die die App nur sieht.
  eigene_uebung: {
    lesen: { eingereicht_am: 'zeit', begruendung: 'text', geprueft_am: 'zeit' },
    spalten: {
      name: ['text', { type: 'string', minLength: 1, maxLength: 120, pattern: '\\S' }], daten: ['json', EIGENE_DATEN],
      muskeln_primaer: ['liste', MUSKELN], muskeln_sekundaer: ['liste', MUSKELN],
      funktionen: ['liste', { type: 'array', maxItems: 10, uniqueItems: true, items: { enum: Object.keys(FUNKTIONEN) } }],
      orte: ['liste', { type: 'array', maxItems: 2, uniqueItems: true, items: { enum: ORTE } }],
      status: ['text', { enum: ['privat', 'eingereicht', 'freigegeben', 'abgelehnt'] }]
    },
    // Zeit des Einreichens setzt der Server, sobald die Übung (wieder) eingereicht wird.
    zusatz: (alt, daten) => (daten.status === 'eingereicht' && alt?.status !== 'eingereicht' ? { eingereicht_am: new Date(), begruendung: null, geprueft_von: null, geprueft_am: null }
      : daten.status === 'privat' && alt && alt.status !== 'privat' ? { begruendung: null, geprueft_von: null, geprueft_am: null } : {})
  },
  // Etappe 4: Coach (Migration 0004). Steht vor vorlage, damit ein neues Ziel und eine Vorlage mit Bezug darauf im selben
  // Abgleich ankommen, ohne dass der weiche Bezug verloren geht (Review A R2).
  ziel: {
    // Paket E1 (0012): Ausgangswert, Erfolge, „Andere Vorbereitung“; 0015: Zielübung. Ältere App-Stände senden sie nicht (Wert bleibt erhalten).
    optional: { ausgangswert: null, erfolge: [], vorbereitung_ab: null, uebung_id: null },
    spalten: {
      art: ['text', { enum: ['kraft', 'gewicht', 'schwaeche', 'ausdauer', 'beweglichkeit', 'gleichgewicht', 'bouldern', 'eigenes'] }],
      text: ['text', TEXT(500)], beobachtung: ['text', TEXT(500)], fokus: ['liste', MUSKELN],
      rang: ['int', { type: 'integer', minimum: 1, maximum: 100 }], aktiv: ['bool', { type: 'boolean' }], abschluss: ['zeit', n(ZEIT)],
      ausgangswert: ['text', TEXT(500)],
      erfolge: ['json', { type: 'array', maxItems: 20, items: { type: 'object', required: ['am'], additionalProperties: false, properties: {
        am: ZEIT, kriterium: n({ type: 'string', maxLength: 500 }), ausgangswert: n({ type: 'string', maxLength: 500 }) } } }],
      vorbereitung_ab: ['zeit', n(ZEIT)], uebung_id: ['text', n({ type: 'string', pattern: `^${UEB}$` })]
    }
  },
  // Unterziele (Migration 0017): Fertigkeit oder Zielwert neben dem Hauptziel; aktiv ist das zuletzt aktivierte (gemeinsam/coach/unterziel.js)
  unterziel: {
    spalten: {
      uebung_id: ['text', { type: 'string', pattern: `^${UEB}$` }], name: ['text', { type: 'string', minLength: 1, maxLength: 120, pattern: '\\S' }],
      wiederholungen: ['int', n({ type: 'integer', minimum: 1, maximum: 1000 })], dauer_s: ['int', n({ type: 'integer', minimum: 1, maximum: 86400 })],
      last_kg: ['zahl', n({ type: 'number', exclusiveMinimum: 0, maximum: 1000 })], rang: ['int', { type: 'integer', minimum: 1, maximum: 1000 }],
      aktiviert_am: ['zeit', n(ZEIT)], geschafft_am: ['zeit', n(ZEIT)],
      koennen: ['json', { type: 'object', maxProperties: 60, propertyNames: { pattern: KATALOG_ID }, additionalProperties: ZEIT }]
    }
  },
  vorlage: {
    // Paket A (0011): Fassung und Ziel. Ältere App-Stände senden beides nicht; dann bleibt der Wert auf dem Server.
    bezug: { ort_id: 'ort', ziel_id: 'ziel' }, weich: ['ziel_id'],
    optional: { fassung: 1, ziel_id: null },
    spalten: {
      name: ['text', { type: 'string', minLength: 1, maxLength: 80, pattern: '\\S' }], art: ['text', { enum: ['einheit', 'grifftraining'] }],
      ort_id: ['text', n(UUID)], bloecke: ['json', { type: 'array', maxItems: 60, items: BLOCK }],
      entwurf: ['bool', { type: 'boolean' }], notiz: ['text', TEXT(2000)],
      fassung: ['int', { type: 'integer', minimum: 1, maximum: 1000000 }], ziel_id: ['text', n(UUID)]
    },
    // Die Fassung steigt mit jeder Änderung der Blöcke und fällt nie (06_Eigene_Einheiten Schritt 6): Die App zählt selbst
    // hoch (ohne Netz sichtbar); hat sie einen älteren Stand oder zählt sie nicht (älterer App-Stand), setzt der Server nach.
    // Die Spalte gehört zu den Daten (kein weiterer Zusatz), deshalb wird der Wert dort gesetzt.
    zusatz: (alt, daten) => {
      const vorher = alt?.fassung ?? 1
      const geaendert = !!alt && kanon('json', alt.bloecke) !== kanon('json', daten.bloecke)
      daten.fassung = Math.min(1000000, Math.max(daten.fassung ?? 1, vorher + (geaendert ? 1 : 0)))
      return {}
    }
  },
  einheit: {
    bezug: { vorlage_id: 'vorlage', ort_id: 'ort' },
    kinder: [['einheit_uebung', 'einheit_id']],
    spalten: {
      quelle: ['text', { enum: ['frei', 'vorlage', 'coach'] }], vorlage_id: ['text', n(UUID)],
      vorlage_version: ['int', n({ type: 'integer', minimum: 1, maximum: 1000000 })], name: ['text', TEXT(80)], ort_id: ['text', n(UUID)],
      begonnen_am: ['zeit', ZEIT], beendet_am: ['zeit', n(ZEIT)], regelversion: ['text', TEXT(20)], katalogstand: ['text', TEXT(20)],
      notiz: ['text', TEXT(2000)]
    }
  },
  einheit_uebung: {
    bezug: { einheit_id: 'einheit' },
    kinder: [['satz', 'einheit_uebung_id'], ['rueckmeldung', 'id']],
    spalten: {
      einheit_id: ['text', UUID], reihenfolge: ['int', { type: 'integer', minimum: 0, maximum: 1000 }],
      uebung_quelle: ['text', { enum: ['katalog', 'eigene', 'frei'] }], uebung_id: ['text', n({ type: 'string', pattern: UEBUNG_ID })],
      uebung_version: ['text', TEXT(20)], name: ['text', { type: 'string', minLength: 1, maxLength: 120, pattern: '\\S' }],
      soll: ['json', SOLL], notiz: ['text', TEXT(1000)],
      // Paket A (0011): Stand für heute: Block der Vorlage (Index), heute ausgelassen, für heute verworfene Ausführungen (Tausch)
      heute: ['json', { type: 'object', additionalProperties: false, properties: {
        block: { type: ['integer', 'null'], minimum: 0, maximum: 59 }, ausgelassen: { type: 'boolean' },
        verworfen: { type: 'array', maxItems: 20, uniqueItems: true, items: { type: 'string', pattern: UEBUNG_ID } },
        // Unterziel, dem die Übung in dieser Einheit dient, und die Marke, die ihre ersten Sätze prüfen (0017)
        unterziel: UUID, probe: { type: 'object', additionalProperties: false, required: ['wert', 'saetze'], properties: { wert: { type: 'integer', minimum: 1, maximum: 86400 }, saetze: { type: 'integer', minimum: 1, maximum: 10 } } } } }]
    },
    optional: { heute: {} }
  },
  satz: {
    bezug: { einheit_uebung_id: 'einheit_uebung' },
    spalten: {
      einheit_uebung_id: ['text', UUID], nr: ['int', { type: 'integer', minimum: 1, maximum: 100 }],
      seite: ['text', { enum: ['links', 'rechts', null] }], wiederholungen: ['int', n({ type: 'integer', minimum: 0, maximum: 1000 })],
      last_kg: ['zahl', n({ type: 'number', minimum: -500, maximum: 1000 })], dauer_s: ['int', n({ type: 'integer', minimum: 0, maximum: 86400 })],
      strecke_m: ['zahl', n({ type: 'number', minimum: 0, maximum: 1000000 })], erledigt_am: ['zeit', n(ZEIT)]
    }
  },
  rueckmeldung: {
    festeId: 'einheit_uebung',
    spalten: { wert: ['text', { enum: ['erledigt', 'zu_einfach', 'zu_schwer'] }], notiz: ['text', TEXT(500)] }
  },
  geraeteauswahl: {
    schluessel: 'ausfuehrung_id',
    spalten: { ausfuehrung_id: ['text', UUID], gewaehlt: ['bool', { type: 'boolean' }] }
  },
  sporttag: {
    optional: { bereiche: [] },
    spalten: {
      art: ['text', { enum: ['bouldern', 'andere'] }], name: ['text', TEXT(80)], datum: ['datum', DATUM], beginn: ['zeit', n(ZEIT)], ende: ['zeit', n(ZEIT)],
      status: ['text', { enum: ['geplant', 'stattgefunden', 'ausgefallen'] }], intensitaet: ['text', { enum: ['leicht', 'regulaer', 'sehr_fordernd', null] }],
      gemeldet_am: ['zeit', n(ZEIT)], notiz: ['text', TEXT(500)],
      bereiche: ['liste', { type: 'array', maxItems: 8, uniqueItems: true, items: { enum: ['finger_griff', 'zug', 'schulter', 'druck', 'beine', 'rumpf', 'nacken'] } }]
    }
  },
  test_ergebnis: {
    bezug: { einheit_uebung_id: 'einheit_uebung' }, weich: ['einheit_uebung_id'],
    spalten: {
      durchgang_id: ['text', n(UUID)], test: ['text', { type: 'string', pattern: '^(knie_wand|wandliegestuetz|aufstehen_30s|zusatz_[AB][1-7]|einschaetzung)$' }],
      seite: ['text', { enum: ['links', 'rechts', null] }], wert: ['zahl', n({ type: 'number', minimum: 0, maximum: 99999 })],
      einheit: ['text', n({ type: 'string', pattern: '^[a-z%/]{1,10}$' })],
      status: ['text', { enum: ['abgeschlossen', 'teilweise', 'unsicher', 'ausgelassen', 'abgebrochen'] }],
      // Paket F (4b): Bedingungen der Zusatzkarten, A2, Herkunft und Entscheidung zum Seitenbefund (gemeinsam/coach/tests.js)
      bedingungen: ['json', { type: 'object', maxProperties: 24, additionalProperties: false, properties: {
        fussabstand_cm: { type: 'number', minimum: 0, maximum: 500 }, sitzhoehe_cm: { type: 'number', minimum: 0, maximum: 200 },
        zaehlweise: { enum: ['selbst', 'zweite_person'] }, anstrengung: { enum: ['leicht', 'mittel', 'schwer', 'unsicher'] },
        gleich_wie_letztes: { enum: ['ja', 'anders', 'weiss_nicht'] }, abbruchgrund: { type: 'string', maxLength: 200 },
        teilwert: { type: 'number', minimum: 0, maximum: 100000 }, sekunden: { type: 'integer', minimum: 0, maximum: 3600 },
        quelle: { enum: ['test', 'training', 'selbst'] }, variante: { type: 'string', pattern: '^[a-z0-9_]{1,40}$' },
        geraet: { type: 'string', maxLength: 80 }, griff: { type: 'string', maxLength: 80 }, sitz: { type: 'string', maxLength: 80 },
        unterstuetzung: { type: 'string', maxLength: 80 }, armwinkel: { type: 'string', maxLength: 40 }, griffart: { type: 'string', maxLength: 40 },
        passage: { type: 'string', maxLength: 80 }, probe: { type: 'boolean' }, last_kg: { type: 'number', minimum: 0, maximum: 1000 }, wdh: { type: 'integer', minimum: 0, maximum: 1000 },
        ausfuehrung: { enum: ['wie_vereinbart', 'veraendert', 'unsicher'] }, endregel: { enum: ['geplant', 'offen'] },
        stoppgrund: { enum: ['unsicher_naechste', 'geplant', 'griff_muede', 'unterbrochen', 'beschwerden', 'anderer'] },
        ergebnis: { type: 'string', pattern: '^[a-z_]{1,30}$' }, ergebnis2: { type: 'string', pattern: '^[a-z_]{1,30}$' },
        strecke_m: { type: 'number', minimum: 0, maximum: 100000 }, pausen: { type: 'integer', minimum: 0, maximum: 100 },
        stufe: { type: 'number', minimum: 0, maximum: 100 }, frequenz: { type: 'number', minimum: 0, maximum: 300 },
        zeitgrenze_s: { type: 'integer', minimum: 1, maximum: 600 }, schritte: { type: 'integer', minimum: 0, maximum: 20 },
        tiefe_mm: { type: 'number', minimum: 0, maximum: 200 }, soll: { type: 'integer', minimum: 1, maximum: 50 },
        halte_s: { type: 'integer', minimum: 1, maximum: 600 }, pause_s: { type: 'integer', minimum: 0, maximum: 1800 },
        einschaetzung: { enum: ['regelmaessig', 'gelegentlich', 'kaum', 'weiss_nicht'] },
        hinweis: { enum: ['uebernommen', 'spaeter', 'nicht'] }, nebenziel_id: UUID } }],
      gemessen_am: ['zeit', ZEIT], einheit_uebung_id: ['text', n(UUID)], notiz: ['text', TEXT(500)]
    }
  },
  coach_zustand: {
    schluessel: 'schluessel',
    spalten: {
      // Paket E1: heute (frei, Geräte), wunsch (Tage, Zeitfenster, Häufigkeit), rueckfrage:<Sporttag> (Antwort „Unklar“),
      // neubewertung:<Ausführung> (ab). Paket A: ausblenden:GRU-… (Familie). favorit:<Übung> und beschwerden: seit `ab`, mit
      // `aus` wieder aufgehoben; notiz:<Übung>: bleibender `text`. bekannt:<Ausführung>: „Kenne ich schon“, der Einstieg entfällt;
      // abgeklaert:<Beschwerde>: mit einer Fachperson besprochen, Übungen mit „vorher klären“ sind dafür offen.
      schluessel: ['text', { type: 'string', pattern: `^(ausblenden:${UEB}|ausblenden:GRU-[0-9]{3,6}|abstand:${UEB}|neubewertung:${UEB}|favorit:${UEB}|notiz:${UEB}|bekannt:${UEB}|abgeklaert:B-[A-Z]{1,3}|(favorit|notiz|rueckfrage):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|abschnitt|test_hinweis|heute|wunsch|beschwerden)$` }],
      daten: ['json', { type: 'object', maxProperties: 10, additionalProperties: false, properties: {
        aus: { type: 'boolean' }, angenommen: { type: 'boolean' }, grenze_h: { type: 'integer', minimum: 0, maximum: 400 },
        vorbelastung: { enum: ['bouldern', 'training'] }, ab: ZEIT, gezeigt: ZEIT,
        // Persönlicher Abstand für eine weitere Vorbelastung derselben Übung (05 §5: je Kombination)
        weitere: { type: 'array', maxItems: 1, items: { type: 'object', required: ['vorbelastung', 'grenze_h'], additionalProperties: false, properties: {
          vorbelastung: { enum: ['bouldern', 'training'] }, grenze_h: { type: 'integer', minimum: 0, maximum: 400 }, ab: ZEIT } } }, grund: { type: 'string', maxLength: 200 },
        frei: { type: 'boolean' }, geraete: { type: 'array', maxItems: 60, uniqueItems: true, items: UUID },
        muede: { type: 'array', maxItems: 8, uniqueItems: true, items: { enum: ['finger_griff', 'zug', 'schulter', 'druck', 'beine', 'rumpf', 'allgemein'] } },
        beschwerden: { type: 'boolean' }, ruhig: { type: 'boolean' }, notiz: TEXT(300),
        tage: { type: 'array', maxItems: 7, uniqueItems: true, items: { type: 'integer', minimum: 0, maximum: 6 } },
        fenster: { type: 'array', maxItems: 14, items: { type: 'object', required: ['tag', 'von', 'bis'], additionalProperties: false, properties: {
          tag: { type: 'integer', minimum: 0, maximum: 6 }, von: { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' }, bis: { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' } } } },
        haeufigkeit: n({ type: 'integer', minimum: 1, maximum: 7 }), antwort: { enum: ['unklar'] }, text: { type: 'string', maxLength: 500 } } }]
    }
  },
  entscheidung: {
    bezug: { einheit_id: 'einheit' }, weich: ['einheit_id'],
    spalten: {
      zeit: ['zeit', ZEIT], art: ['text', { type: 'string', pattern: '^[A-Z_]{2,40}$' }], regelversion: ['text', { type: 'string', minLength: 1, maxLength: 20 }],
      katalogstand: ['text', TEXT(20)], grund: ['text', { type: 'string', pattern: '^[a-z_.]{3,80}$' }],
      daten: ['json', { type: 'object', maxProperties: 30, properties: {
        angebote: { type: 'array', maxItems: 10, items: { type: 'object', required: ['uebung_id'], additionalProperties: false, properties: {
          uebung_id: { type: 'string', pattern: KATALOG_ID }, von: { type: ['array', 'null'], maxItems: 20, items: { type: 'integer', minimum: 0, maximum: 86400 } },
          zu: { type: 'array', maxItems: 20, items: { type: 'integer', minimum: 0, maximum: 86400 } }, angenommen: { type: 'boolean' },
          art: { enum: ['schritt', 'stufe', 'last', 'satz', 'dauer', null] } } } } } }],
      einheit_id: ['text', n(UUID)], zurueckgezogen_am: ['zeit', n(ZEIT)]
    }
  }
}
const NAMEN = Object.keys(TABELLEN)
for (const d of Object.values(TABELLEN)) {
  const namen = Object.keys(d.spalten)
  d.schema = { type: 'object', additionalProperties: false, required: namen.filter(k => !(k in (d.optional || {}))), properties: Object.fromEntries(namen.map(k => [k, d.spalten[k][1]])) }
}
const MESSARTEN = ['gewicht', 'umfang', 'koerperfett', 'ruhepuls']
const MESSEINHEIT = { gewicht: 'kg', koerperfett: '%', ruhepuls: 'bpm' }
export const MESSWERTE = Object.fromEntries(MESSARTEN.map(a => [a, MESSEINHEIT[a] || 'cm']))
/** Feste Umfangsarten bis 0.10 (Migration 0013 wandelt sie): von verbundenen Apps weiter angenommen, als art umfang mit Stelle. */
export const ALTE_UMFAENGE = { umfang_taille: 'Taille', umfang_huefte: 'Hüfte', umfang_brust: 'Brust', umfang_oberarm: 'Oberarm', umfang_oberschenkel: 'Oberschenkel' }
/** Messart → Gruppe der Körperdaten (profil.messwerte). */
export const messGruppe = (art) => (art === 'gewicht' ? 'gewicht' : art === 'umfang' ? 'umfang' : 'weitere')

/** Kanonische Form eines Werts für den Vergleich (Zahlen aus numeric, Zeiten, JSON mit sortierten Schlüsseln). */
function kanon(typ, v) {
  if (v === null || v === undefined) return null
  if (typ === 'zahl' || typ === 'int') return Number(v)
  if (typ === 'zeit') return new Date(v).getTime()
  if (typ === 'datum') return String(v).slice(0, 10)
  if (typ === 'json' || typ === 'liste') return JSON.stringify(sortiert(v))
  return v
}
function sortiert(v) {
  if (Array.isArray(v)) return v.map(sortiert)
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map(k => [k, sortiert(v[k])]))
  return v
}

/** Zeile der Datenbank → Form für die App. */
export function ausgabe(tabelle, z) {
  const d = TABELLEN[tabelle]
  return {
    tabelle, id: z.id, version: z.version, aenderung_nr: Number(z.aenderung_nr), geloescht: !!z.geloescht_am,
    geaendert_geraet: z.geaendert_geraet ? z.geaendert_geraet.toISOString() : null, herkunft: z.herkunft,
    daten: Object.fromEntries([...Object.entries(d.spalten).map(([k, [typ]]) => [k, typ]), ...Object.entries(d.lesen || {})].map(([k, typ]) => {
      const v = z[k]
      return [k, v === null || v === undefined ? null : typ === 'zahl' ? Number(v) : typ === 'zeit' ? new Date(v).toISOString() : v]
    }))
  }
}

/** Alle Schreibzugriffe auf die Daten eines Benutzers nacheinander, damit die Änderungsnummern in Reihenfolge sichtbar werden. */
export async function benutzerSperre(c, benutzerId) {
  await c.query(`SELECT pg_advisory_xact_lock(hashtextextended('abgleich:' || $1::text, 0))`, [benutzerId])
}

/**
 * Transaktion unter der Sperre der Person. Weitere Anfragen derselben Person warten im Prozess statt mit einer eigenen
 * Verbindung an der Sperre (höchstens 10, darüber 429): Sonst belegte eine Person alle 10 Verbindungen des Pools.
 */
export function fuerPerson(pool, ich, fn) {
  return nacheinander('person:' + ich, () => transaktion(pool, async (c) => { await benutzerSperre(c, ich); return fn(c) }))
}

/** Vor Admin-Änderungen, die über Fremdschlüssel Zeilen vieler Benutzer ändern (Ort oder Gerät löschen). Feste Reihenfolge. */
export async function alleBenutzerSperren(c) {
  await c.query(`SELECT pg_advisory_xact_lock(hashtextextended('abgleich:' || id::text, 0)) FROM (SELECT id FROM benutzer ORDER BY id) b`)
}

/**
 * Enthält ein Wert irgendwo das Zeichen NUL (auch in Schlüsseln von Objekten)? PostgreSQL speichert es weder in Text (22021)
 * noch in JSON (22P05); ohne diese Prüfung bräche ein solcher Eintrag den ganzen Abgleich ab (Prüfbericht S4). Iterativ.
 */
function mitNul(w) {
  const stapel = [w]
  while (stapel.length) {
    const x = stapel.pop()
    if (typeof x === 'string') { if (x.includes('\0')) return true; continue }
    if (!x || typeof x !== 'object') continue
    for (const [k, y] of Object.entries(x)) { if (k.includes('\0')) return true; stapel.push(y) }
  }
  return false
}

/** Tiefe eines JSON-Werts (iterativ, ohne Rekursion). */
function tiefe(w) {
  let max = 0
  const stapel = [[w, 1]]
  while (stapel.length) {
    const [x, t] = stapel.pop()
    if (!x || typeof x !== 'object') continue
    if (t > max) max = t
    if (t > 13) return t
    for (const y of Object.values(x)) stapel.push([y, t + 1])
  }
  return max
}

/** Halbe Ersatzzeichen (etwa ein beim Kürzen zerschnittenes Emoji) werden zu U+FFFD: jsonb nimmt sie nicht an (22P02), Textspalten speichern sie ohnehin so. */
const wohlgeformt = (w) => (typeof w === 'string' ? w.toWellFormed() : Array.isArray(w) ? w.map(wohlgeformt)
  : w && typeof w === 'object' ? Object.fromEntries(Object.entries(w).map(([k, v]) => [k.toWellFormed(), wohlgeformt(v)])) : w)

const dbWert = (typ, v) => (v === undefined ? null : typ === 'json' ? JSON.stringify(v) : v)

/** zeile: aktuelle Fassung des Servers, die das Gerät übernimmt; konflikt: unterlegene Fassung des Geräts, die erhalten bleibt. */
class Abgelehnt extends Error { constructor(schluessel, { zeile = null, konflikt = null } = {}) { super(schluessel); this.schluessel = schluessel; this.zeile = zeile; this.konflikt = konflikt } }

async function bezuegePruefen(c, ich, d, daten) {
  for (const [spalte, ziel] of Object.entries(d.bezug || {})) {
    const wert = daten[spalte]
    if (wert === null || wert === undefined) continue
    if (ziel === 'ort') { if (!(await c.query('SELECT 1 FROM ort WHERE id = $1', [wert])).rowCount) daten[spalte] = null; continue }
    const { rows: [z] } = await c.query(`SELECT benutzer_id, geloescht_am FROM ${ziel} WHERE id = $1`, [wert])
    // Weiche Bezüge (Vorlage einer Einheit, Einheit einer Entscheidung, Übung einer Messung): fehlt die Zeile, wird der
    // Bezug leer; ist sie gelöscht, bleibt die eigene Zeile erhalten (sie ist kein Kind).
    const weich = spalte === 'vorlage_id' || (d.weich || []).includes(spalte)
    if (!z) {
      if (weich) { daten[spalte] = null; continue }
      throw new Abgelehnt('abgleich.bezug_fehlt')
    }
    if (z.benutzer_id !== ich) throw new Abgelehnt('abgleich.fremd')
    if (z.geloescht_am && !weich) daten.__elternGeloescht = z.geloescht_am
  }
  if (d.schluessel === 'ausfuehrung_id' && !(await c.query('SELECT 1 FROM geraet_ausfuehrung WHERE id = $1', [daten.ausfuehrung_id])).rowCount)
    throw new Abgelehnt('abgleich.bezug_fehlt')
}

/** Kinder bekommen die Löschzeit der Eltern; so holt das Wiederherstellen genau die mitgelöschten Kinder zurück. */
async function kinderLoeschen(c, tabelle, ids, zeit) {
  for (const [kind, spalte] of ids.length ? TABELLEN[tabelle].kinder || [] : []) {
    const { rows } = await c.query(`UPDATE ${kind} SET geloescht_am = $2 WHERE ${spalte} = ANY($1) AND geloescht_am IS NULL RETURNING id`, [ids, zeit])
    await kinderLoeschen(c, kind, rows.map(r => r.id), zeit)
  }
}
async function kinderWiederherstellen(c, tabelle, ids, zeit) {
  for (const [kind, spalte] of ids.length ? TABELLEN[tabelle].kinder || [] : []) {
    const { rows } = await c.query(`UPDATE ${kind} SET geloescht_am = NULL WHERE ${spalte} = ANY($1) AND geloescht_am = $2 RETURNING id`, [ids, zeit])
    await kinderWiederherstellen(c, kind, rows.map(r => r.id), zeit)
  }
}

const MB = 1024 * 1024
/**
 * Grenzen je Person (ASVS 2.4.1; Audit M14, Prüfbericht S3). Je Tabelle höchstens `zeilen` Zeilen (Grabsteine zählen mit,
 * bei eigenen Übungen nur die der letzten `grabsteine.tage` Tage, siehe gezaehlt) und `byte` Byte in Text- und JSON-Feldern
 * (Spalte groesse, Migration 0010). Ist eine Grenze erreicht, legt der Abgleich
 * dort nichts Neues an und lässt vorhandene Zeilen nicht weiter wachsen; ändern, kürzen und löschen gehen weiter.
 * `zeilen` ist die Obergrenze für alle Tabellen, `tabellen` setzt niedrigere Werte, wo der Bedarf klein oder die Zeile
 * groß sein kann. Bemessen am Bedarf vieler Jahre Training mit Reserve (Begründung je Tabelle unten).
 * seiteByte: höchstens so viel Inhalt je Seite des Abgleichs; ansicht: Admin-Ansicht der Daten je Tabelle.
 */
export const GRENZEN = {
  zeilen: 100_000, byte: 4 * MB, konflikte: 1000, seiteByte: 4 * MB, ansicht: { zeilen: 500, byte: 1 * MB },
  tabellen: {
    // 5 Messungen am Tag über 10 Jahre; Text je Messwert rund 15 Byte (Art, Einheit), Notizen selten
    messwert: { zeilen: 20_000, byte: 2 * MB },
    // üblich einige Dutzend zu 2–5 KB; erlaubt sind je Übung 60 KB. Grabsteine zählen 30 Tage als Zeile mit (so lange behalten
    // sie ihren Inhalt); danach entfernt sie aufbewahrung.js oder verschlankt sie, wenn der Coach sie für den Verlauf braucht
    // (rund 0,1–1 KB), auf höchstens grabsteine.zeilen je Person. Ihre Byte zählen immer gegen die 4 MB. Löschen und neu
    // anlegen schafft so nie mehr als 500 Zeilen in 30 Tagen, und der Speicher bleibt begrenzt (Abgleich L13).
    eigene_uebung: { zeilen: 500, byte: 4 * MB, grabsteine: { tage: 30, zeilen: 2000 } },
    // üblich einige Dutzend zu 1–2 KB; eine Vorlage kann bis rund 180 KB haben (60 Blöcke mit Text)
    vorlage: { zeilen: 500, byte: 4 * MB },
    // 2 Einheiten am Tag über 27 Jahre; Text je Einheit rund 50 Byte, Notiz bis 2.000 Zeichen
    einheit: { zeilen: 20_000, byte: 4 * MB },
    // Text je Übung der Einheit rund 150 Byte (Name, Vorgabe): 100.000 Übungen brauchen 15 MB
    einheit_uebung: { byte: 16 * MB },
    // wenige aktive Ziele, abgeschlossene bleiben; Text bis 1.000 Zeichen je Ziel
    ziel: { zeilen: 500, byte: 2 * MB },
    // zehn offene (Grenze der App), geschaffte bleiben; abgehakte Schritte bis 8 KB je Unterziel
    unterziel: { zeilen: 500, byte: 1 * MB },
    // 5 Sporttage am Tag über 10 Jahre
    sporttag: { zeilen: 20_000, byte: 2 * MB },
    // Grundtest monatlich mit Zusatztests: einige Hundert in Jahren
    test_ergebnis: { zeilen: 10_000 },
    // höchstens 2 Schlüssel je Katalogübung (1.351 Übungen) und 2 weitere
    coach_zustand: { zeilen: 10_000, byte: 2 * MB },
    // je Entscheidung rund 2 KB (gemessen 1,9–2,3 KB): 32 MB reichen für rund 15.000 Entscheidungen
    entscheidung: { zeilen: 20_000, byte: 32 * MB }
  }
}
/**
 * Zählt die Zeile gegen die Zeilengrenze ihrer Tabelle? Alte Grabsteine eigener Übungen nicht (GRENZEN, Abgleich L13); ihre
 * Byte zählen immer (sonst ließe sich ein alter Grabstein unbegrenzt füllen). jetzt: Zeit der Datenbank in ms (korbSchreiben),
 * die Frist in Stunden wie in gezaehltSql (ohne Sprung bei der Sommerzeit).
 */
export function gezaehlt(tabelle, zeile, jetzt = Date.now()) {
  const g = GRENZEN.tabellen[tabelle]?.grabsteine
  return !(g && zeile.geloescht_am && jetzt - new Date(zeile.geloescht_am).getTime() > g.tage * 86_400_000)
}
/** Bedingung in SQL wie gezaehlt (für die Zahl der Zeilen je Person). */
function gezaehltSql(tabelle) {
  const g = GRENZEN.tabellen[tabelle]?.grabsteine
  return g ? `geloescht_am IS NULL OR geloescht_am >= now() - make_interval(hours => ${Number(g.tage) * 24})` : 'true'
}
/** Wirksame Grenzen einer Tabelle. */
export function grenzeFuer(tabelle) {
  const t = GRENZEN.tabellen[tabelle] || {}
  return { zeilen: Math.min(GRENZEN.zeilen, t.zeilen ?? Infinity), byte: t.byte ?? GRENZEN.byte }
}

/** Gerätezeit als Date; null, wenn sie fehlt oder kein Zeitpunkt ist (Schaltsekunde 23:59:60 besteht das Schema, Date kennt sie nicht). */
const geraetezeit = (s) => { const d = s ? new Date(s) : null; return d && !Number.isNaN(d.getTime()) ? d : null }

async function konfliktMerken(c, ich, tabelle, id, gewinner, daten, geloescht, geraet) {
  await c.query(`INSERT INTO abgleich_konflikt (benutzer_id, tabelle, zeile_id, gewinner, unterlegen, unterlegen_geloescht, unterlegen_geraet)
    VALUES ($1, $2, $3, $4, $5, $6, $7)`, [ich, tabelle, id, gewinner, JSON.stringify(daten), geloescht, geraet])
  await c.query(`DELETE FROM abgleich_konflikt WHERE benutzer_id = $1 AND id NOT IN (SELECT id FROM abgleich_konflikt WHERE benutzer_id = $1 ORDER BY erstellt_am DESC LIMIT $2)`, [ich, GRENZEN.konflikte])
}

/** Darf die Person diese eigene Übung im Training nutzen? Die eigene (auch gelöscht) oder eine freigegebene einer anderen Person. */
async function eigeneSichtbar(c, ich, ids) {
  if (!ids.length) return new Set()
  const { rows } = await c.query(`SELECT id FROM eigene_uebung WHERE id = ANY($1) AND (benutzer_id = $2 OR (status = 'freigegeben' AND geloescht_am IS NULL))`, [ids, ich])
  return new Set(rows.map(r => r.id))
}

/** Muskeln einer eigenen Übung müssen Begriffe des Katalogs sein (sonst passt weder Filter noch Muskelkarte). */
async function muskelnPruefen(c, liste) {
  if (!liste.length) return
  const { rows: [r] } = await c.query(`SELECT count(*) FILTER (WHERE schluessel = ANY($1))::int AS bekannt, count(*)::int AS alle FROM begriff WHERE art = 'muskel'`, [liste])
  if (r.alle && r.bekannt !== new Set(liste).size) throw new Abgelehnt('abgleich.schema')
}

/**
 * Regeln für den Besitzer einer eigenen Übung: Eine freigegebene gehört dem Katalog der Installation und ändert nur ein
 * Admin (auch kein Löschen). Eine abgelehnte ändert er erst, wenn sein Gerät die Entscheidung kennt (Version), damit er die
 * Begründung sieht. Er setzt nur privat oder eingereicht (bei einer abgelehnten darf sie beim Bearbeiten abgelehnt bleiben);
 * einreichen nur mit mindestens einem Hauptmuskel.
 */
function eigeneRegeln(alt, daten, e) {
  // Das Gerät übernimmt die Fassung des Servers (sonst bliebe es bei einem alten Stand hängen); seine Fassung bleibt als Konflikt erhalten.
  const mit = { zeile: alt, konflikt: { daten, geloescht: !!e.geloescht } }
  if (alt?.status === 'freigegeben') throw new Abgelehnt('abgleich.freigegeben', mit)
  if (alt?.status === 'abgelehnt' && e.version_basis !== alt.version) throw new Abgelehnt('abgleich.geprueft', mit)
  if (!daten) return
  const erlaubt = ['privat', 'eingereicht', ...(alt?.status === 'abgelehnt' ? ['abgelehnt'] : [])]
  if (!erlaubt.includes(daten.status)) throw new Abgelehnt('abgleich.schema')
  if (daten.status === 'eingereicht' && !daten.muskeln_primaer.length) throw new Abgelehnt('abgleich.muskeln_fehlen')
}

/**
 * Ein Eintrag des Ausgangskorbs. Ergebnis: {status: ok|konflikt, zeile} oder Abgelehnt.
 * menge: {zeilen, byte, grenze} der Tabelle für diese Person (Stand vor dem Eintrag); buchung: Zuwachs, den der Aufrufer
 * nach dem Sicherungspunkt übernimmt ({neu, byte}).
 */
async function eintragSchreiben(c, req, ich, e, tabelle, herkunft = 'app', menge = null, buchung = {}) {
  const d = TABELLEN[tabelle]
  const spalten = Object.keys(d.spalten)
  const geraet = geraetezeit(e.geaendert_geraet)
  let id = e.id
  let alt = (await c.query(`SELECT * FROM ${tabelle} WHERE id = $1 FOR UPDATE`, [id])).rows[0]
  if (alt && alt.benutzer_id !== ich) throw new Abgelehnt('abgleich.fremd')
  /** Grenzen der Tabelle nach dem Schreiben (Prüfbericht S3): Wächst die Größe darüber, wird der Eintrag abgelehnt. */
  // Zeilen zählt nur, was gezaehlt() zählt: Wird ein alter Grabstein einer eigenen Übung wiederhergestellt, ist das eine neue
  // Zeile. Byte zählen immer.
  const buchen = (vorher, z) => {
    const jetzt = menge?.jetzt ?? Date.now()
    const war = !!vorher && gezaehlt(tabelle, vorher, jetzt), ist = gezaehlt(tabelle, z, jetzt)
    const byte = (z.groesse ?? 0) - (vorher?.groesse ?? 0)
    if (menge && vorher && ist && !war && menge.zeilen >= menge.grenze.zeilen) throw new Abgelehnt('abgleich.grenze')
    if (menge && byte > 0 && menge.byte + byte > menge.grenze.byte) throw new Abgelehnt('abgleich.grenze')
    Object.assign(buchung, { neu: ist && !war, byte })
    return z
  }

  let daten = null
  if (e.daten !== undefined && e.daten !== null) {
    // Spalten, die die App nur liest (Begründung, Prüfzeit), darf sie mitsenden; sie werden nicht geschrieben.
    if (d.lesen && Object.keys(d.lesen).some(k => k in e.daten)) { e.daten = { ...e.daten }; for (const k of Object.keys(d.lesen)) delete e.daten[k] }
    if (!req.compileValidationSchema(d.schema)(e.daten) || mitNul(e.daten)) throw new Abgelehnt('abgleich.schema')
    if (['eigene_uebung', 'entscheidung'].includes(tabelle) && Buffer.byteLength(JSON.stringify(e.daten.daten)) > 60000) throw new Abgelehnt('abgleich.schema')
    // JSON-Felder höchstens 12 Ebenen tief (sonst scheitern Vergleich und PostgreSQL an der Tiefe)
    if (Object.values(d.spalten).some(([typ], i) => typ === 'json' && tiefe(e.daten[Object.keys(d.spalten)[i]]) > 12)) throw new Abgelehnt('abgleich.schema')
    daten = wohlgeformt(e.daten)
    for (const [k, leer] of Object.entries(d.optional || {})) if (!(k in daten)) daten[k] = alt && alt[k] != null ? alt[k] : leer
  } else if (!e.geloescht) throw new Abgelehnt('abgleich.schema')
  if (daten && tabelle === 'einheit_uebung' && (daten.uebung_quelle === 'frei') !== (daten.uebung_id === null)) throw new Abgelehnt('abgleich.schema')
  if (daten && tabelle === 'einheit_uebung' && daten.uebung_quelle !== 'frei' && !QUELLE_PASST[daten.uebung_quelle].test(daten.uebung_id)) throw new Abgelehnt('abgleich.schema')
  if (daten && tabelle === 'messwert') {
    if (Object.hasOwn(ALTE_UMFAENGE, daten.art)) { daten.stelle ??= ALTE_UMFAENGE[daten.art]; daten.art = 'umfang' }
    if (typeof daten.stelle === 'string') daten.stelle = daten.stelle.replace(/\s+/g, ' ').trim() || null
    if (MESSWERTE[daten.art] !== daten.einheit || (daten.art === 'umfang') !== (daten.stelle != null) || (daten.seite && daten.art !== 'umfang')) throw new Abgelehnt('abgleich.schema')
  }
  // Sprache der Texte einer eigenen Übung (Paket E2): Voreinstellung de, auch für ältere App-Stände
  if (daten && tabelle === 'eigene_uebung' && !daten.daten.sprache) daten.daten = { ...daten.daten, sprache: 'de' }
  // Ein Zielwert: Wiederholungen oder Sekunden
  if (daten && tabelle === 'unterziel' && (daten.wiederholungen === null) === (daten.dauer_s === null)) throw new Abgelehnt('abgleich.schema')
  if (daten && tabelle === 'einheit' && daten.beendet_am && new Date(daten.beendet_am) < new Date(daten.begonnen_am)) throw new Abgelehnt('abgleich.schema')

  // Feste IDs: Profil = eigener Benutzer, Rückmeldung = eigene Übung einer Einheit.
  if (d.festeId === 'benutzer' && id !== ich) throw new Abgelehnt('abgleich.fremd')
  // Löschen, was es hier nicht gibt (ohne Netz angelegt und wieder gelöscht), ist erledigt, auch wenn die Übung einer Rückmeldung fehlt.
  if (!alt && !daten) return { status: 'ok', zeile: null }
  if (d.festeId === 'einheit_uebung') {
    const { rows: [u] } = await c.query('SELECT benutzer_id, geloescht_am FROM einheit_uebung WHERE id = $1', [id])
    if (!u) throw new Abgelehnt('abgleich.bezug_fehlt')
    if (u.benutzer_id !== ich) throw new Abgelehnt('abgleich.fremd')
    if (u.geloescht_am && daten) daten.__elternGeloescht = u.geloescht_am
  }
  // Geräteauswahl: eine Zeile je Funktion. Hat ein anderes Gerät sie schon unter anderer ID angelegt, gilt diese Zeile.
  if (d.schluessel && daten && !alt) {
    alt = (await c.query(`SELECT * FROM ${tabelle} WHERE benutzer_id = $1 AND ${d.schluessel} = $2 FOR UPDATE`, [ich, daten[d.schluessel]])).rows[0]
    if (alt) id = alt.id
  }
  if (alt && d.schluessel && daten && alt[d.schluessel] !== daten[d.schluessel]) throw new Abgelehnt('abgleich.schema')
  if (daten) {
    if (tabelle === 'einheit_uebung' && daten.uebung_quelle === 'katalog' &&
      !(await c.query('SELECT 1 FROM katalog_uebung WHERE id = $1', [daten.uebung_id])).rowCount) throw new Abgelehnt('abgleich.bezug_fehlt')
    // Eigene Übung: die eigene (auch gelöschte, sie bleibt im Verlauf) oder eine freigegebene einer anderen Person. Ist sie
    // inzwischen zurückgezogen, gelöscht oder unbekannt (z. B. offline aus einem alten Stand gewählt), wird der Eintrag eine
    // freie Aktivität mit demselben Namen: Sätze und Rückmeldung gehen nie verloren, fremde private Übungen bleiben verborgen.
    if (tabelle === 'einheit_uebung' && daten.uebung_quelle === 'eigene' && !(await eigeneSichtbar(c, ich, [daten.uebung_id])).has(daten.uebung_id)) {
      daten.uebung_quelle = 'frei'; daten.uebung_id = null
    }
    if (tabelle === 'vorlage') {
      const bloecke = daten.bloecke.filter(b => b.art === 'uebung' && b.uebung_quelle && b.uebung_quelle !== 'frei')
      for (const b of bloecke) if (!b.uebung_id || !QUELLE_PASST[b.uebung_quelle].test(b.uebung_id)) throw new Abgelehnt('abgleich.schema')
      const eigene = bloecke.filter(b => b.uebung_quelle === 'eigene')
      const sichtbar = await eigeneSichtbar(c, ich, [...new Set(eigene.map(b => b.uebung_id))])
      for (const b of eigene) if (!sichtbar.has(b.uebung_id)) { b.uebung_quelle = 'frei'; delete b.uebung_id }
    }
    if (tabelle === 'eigene_uebung') await muskelnPruefen(c, [...daten.muskeln_primaer, ...daten.muskeln_sekundaer])
    await bezuegePruefen(c, ich, d, daten)
  }
  // Unter gelöschten Eltern wird ein Kind mit der Löschzeit der Eltern abgelegt: nicht sichtbar, aber nicht verloren;
  // stellt jemand die Eltern wieder her, kommt es mit zurück.
  const elternZeit = daten?.__elternGeloescht || null
  const elternWeg = !!elternZeit
  if (daten) delete daten.__elternGeloescht
  const loeschen = !!e.geloescht || elternWeg

  const schreiben = async () => {
    const zusatz = daten && d.zusatz ? d.zusatz(alt, daten) : {}
    if (!alt) {
      if (menge && menge.zeilen >= menge.grenze.zeilen) throw new Abgelehnt('abgleich.grenze')
      const namen = ['id', 'benutzer_id', 'geaendert_geraet', 'herkunft', 'geloescht_am', ...spalten, ...Object.keys(zusatz)]
      const werte = [id, ich, geraet, herkunft, elternZeit || (loeschen ? new Date() : null), ...spalten.map(k => dbWert(d.spalten[k][0], daten[k])), ...Object.values(zusatz)]
      const { rows: [z] } = await c.query(`INSERT INTO ${tabelle} (${namen.join(', ')}) VALUES (${namen.map((_, i) => '$' + (i + 1)).join(', ')}) RETURNING *`, werte)
      return buchen(null, z)
    }
    const satz = daten ? [...spalten, ...Object.keys(zusatz)] : []
    const werte = [id, geraet, loeschen, elternZeit, herkunft, ...satz.map(k => (k in zusatz ? zusatz[k] : dbWert(d.spalten[k][0], daten[k])))]
    const { rows: [z] } = await c.query(`UPDATE ${tabelle} SET geaendert_geraet = $2, herkunft = $5,
        geloescht_am = CASE WHEN $4::timestamptz IS NOT NULL THEN $4::timestamptz WHEN $3 THEN COALESCE(geloescht_am, now()) ELSE NULL END
        ${satz.map((k, i) => `, ${k} = $${i + 6}`).join('')} WHERE id = $1 RETURNING *`, werte)
    buchen(alt, z)
    if (loeschen && !alt.geloescht_am) await kinderLoeschen(c, tabelle, [id], z.geloescht_am)
    if (!loeschen && alt.geloescht_am) await kinderWiederherstellen(c, tabelle, [id], alt.geloescht_am)
    return z
  }

  const gleich = !!alt && (!!alt.geloescht_am === loeschen) && (!daten || spalten.every(k => kanon(d.spalten[k][0], alt[k]) === kanon(d.spalten[k][0], daten[k])))
  if (tabelle === 'eigene_uebung' && !gleich) eigeneRegeln(alt, daten, e)
  if (!alt) return { status: 'ok', zeile: await schreiben() }
  if (gleich) return { status: 'ok', zeile: alt }
  if (alt.version === e.version_basis) return { status: 'ok', zeile: await schreiben() }
  // Neu angelegt auf einem Grabstein (feste IDs: Rückmeldung, Profil; das Gerät kannte die Zeile nicht mehr): kein Konflikt.
  if (alt.geloescht_am && e.version_basis == null && !loeschen) return { status: 'ok', zeile: await schreiben() }

  // Gleichzeitige Änderung: spätere Gerätezeit gewinnt (Gleichstand: Server). Die unterlegene Fassung bleibt erhalten.
  // Listen in d.vereinigen (Beschwerden) gelten in beiden Fällen vereinigt: Was ein Gerät eingetragen hat, geht nie verloren.
  const altDaten = ausgabe(tabelle, alt).daten
  const vereint = (k) => [...new Set([...(alt[k] || []), ...(daten[k] || [])])].sort()
  if (geraet && (!alt.geaendert_geraet || geraet > alt.geaendert_geraet)) {
    // Bringt die Vereinigung etwas dazu, was das Gerät nicht geschickt hat, nennt die Antwort den Server als Gewinner: Die App
    // hält die Zeile sonst für ihre eigene Fassung, und ein noch offenes Formular überschreibt die ergänzte Beschwerde still.
    const dazu = !!daten && (d.vereinigen || []).some(k => vereint(k).length > (daten[k] || []).length)
    if (daten) for (const k of d.vereinigen || []) daten[k] = vereint(k)
    await konfliktMerken(c, ich, tabelle, id, 'geraet', altDaten, !!alt.geloescht_am, alt.geaendert_geraet)
    return { status: 'konflikt', gewinner: dazu ? 'server' : 'geraet', zeile: await schreiben() }
  }
  await konfliktMerken(c, ich, tabelle, id, 'server', daten ?? altDaten, loeschen, geraet)
  // Der Server gewinnt (Prüfbericht S1): Einträge, die nur das Gerät in diesen Listen hatte, kommen in die Zeile des Servers,
  // mit neuer Version und Änderungsnummer, damit das Gerät sie behält und die anderen Geräte sie bekommen. Nicht in einen
  // Grabstein und nicht, wenn das Gerät gelöscht hat; die Gerätezeit der Serverfassung bleibt.
  const neu = daten && !loeschen && !alt.geloescht_am ? (d.vereinigen || []).filter(k => vereint(k).length > (alt[k] || []).length) : []
  if (neu.length) {
    const { rows: [z] } = await c.query(`UPDATE ${tabelle} SET herkunft = $2${neu.map((k, i) => `, ${k} = $${i + 3}`).join('')} WHERE id = $1 RETURNING *`,
      [id, herkunft, ...neu.map(vereint)])
    return { status: 'konflikt', gewinner: 'server', zeile: buchen(alt, z) }
  }
  return { status: 'konflikt', gewinner: 'server', zeile: alt }
}

/**
 * Schreibt einen Korb von Änderungen eines Benutzers (Sperre je Benutzer und Transaktion hält der Aufrufer). Eltern vor
 * Kindern, je Eintrag ein Sicherungspunkt; abgelehnte Einträge betreffen nur sich selbst. herkunft: app oder verbindung:<id>.
 */
export async function korbSchreiben(c, req, ich, aenderungen, herkunft = 'app') {
  // SQL-Bezeichner kommen ausschließlich aus der Tabellendefinition, auch bei internen Aufrufen ohne HTTP-Schema.
  const reihe = aenderungen.map((e, i) => ({ e, i, rang: NAMEN.indexOf(e.tabelle) })).sort((a, b) => a.rang - b.rang || a.i - b.i)
  const ergebnisse = new Array(aenderungen.length)
  // Menge je Tabelle (Zeilen und Byte der Person, Grabsteine zählen mit, siehe gezaehlt), fortgeschrieben mit jedem Eintrag dieser Anfrage:
  // An der Grenze nur noch vorhandene Zeilen ändern, keine neuen und kein Wachstum (GRENZEN).
  const mengen = new Map()
  const { rows: [{ ms }] } = await c.query(`SELECT (extract(epoch FROM now()) * 1000)::float8 AS ms`)
  for (const rang of new Set(reihe.map(r => r.rang))) {
    if (rang < 0) continue
    const t = NAMEN[rang]
    const { rows: [m] } = await c.query(`SELECT (count(*) FILTER (WHERE ${gezaehltSql(t)}))::int AS zeilen, coalesce(sum(groesse), 0)::bigint AS byte FROM ${t} WHERE benutzer_id = $1`, [ich])
    mengen.set(t, { zeilen: m.zeilen, byte: Number(m.byte), grenze: grenzeFuer(t), jetzt: ms })
  }
  for (const { e, i, rang } of reihe) {
    if (rang < 0) {
      ergebnisse[i] = { tabelle: e.tabelle, id: e.id, status: 'abgelehnt', fehler: 'abgleich.schema', zeile: null }
      continue
    }
    const tabelle = NAMEN[rang]
    const menge = mengen.get(tabelle), buchung = { neu: false, byte: 0 }
    await c.query('SAVEPOINT eintrag')
    try {
      const r = await eintragSchreiben(c, req, ich, e, tabelle, herkunft, menge, buchung)
      await c.query('RELEASE SAVEPOINT eintrag')
      menge.zeilen += buchung.neu ? 1 : 0
      menge.byte += buchung.byte
      // gewinner (L11): welche Fassung im Konflikt gilt; die App erkennt ihren Sieg sonst nur an der Gerätezeit, die bei
      // gleicher Millisekunde auf beiden Seiten gleich ist (Gleichstand: Server).
      ergebnisse[i] = { tabelle: e.tabelle, id: e.id, status: r.status, ...(r.gewinner ? { gewinner: r.gewinner } : {}), zeile: r.zeile ? ausgabe(e.tabelle, r.zeile) : null }
    } catch (err) {
      await c.query('ROLLBACK TO SAVEPOINT eintrag')
      // Verstöße gegen Regeln der Datenbank (CHECK, Fremdschlüssel, NOT NULL) und Datenfehler (SQLSTATE-Klasse 22, etwa NUL in
      // Text oder JSON; Prüfbericht S4) gelten wie ein Schemafehler und betreffen nur den Eintrag; alles andere bricht ab.
      const datenfehler = /^22/.test(String(err.code ?? '')) || ['23514', '23503', '23502', '54001'].includes(err.code)
      const schluessel = err instanceof Abgelehnt ? err.schluessel : err instanceof RangeError || datenfehler ? 'abgleich.schema' : null
      if (!schluessel) throw err
      if (err instanceof Abgelehnt && err.konflikt?.daten && err.zeile)
        await konfliktMerken(c, ich, e.tabelle, e.id, 'server', err.konflikt.daten, err.konflikt.geloescht, geraetezeit(e.geaendert_geraet))
      ergebnisse[i] = { tabelle: e.tabelle, id: e.id, status: 'abgelehnt', fehler: schluessel, ...(err instanceof Abgelehnt && err.zeile ? { gewinner: 'server' } : {}), zeile: err instanceof Abgelehnt && err.zeile ? ausgabe(e.tabelle, err.zeile) : null }
    }
  }
  return ergebnisse
}

const GRENZE = 1000

/**
 * Änderungen des Benutzers mit aenderung_nr > seit, über alle Tabellen in Reihenfolge der Nummer. Für einen stimmigen Stand
 * hält der Aufrufer eine Transaktion mit benutzerSperre (Prüfbericht S2). Eine Seite hat höchstens grenze Zeilen und
 * GRENZEN.seiteByte Byte Inhalt (Prüfbericht S3; mindestens eine Zeile): erst Nummern und Größen, dann die Zeilen der Seite.
 */
export async function aenderungenLesen(db, ich, seit, grenze = GRENZE, tabellen = NAMEN, bereinigt = 0) {
  // Grabsteine bis zu dieser Nummer sind entfernt (aufbewahrung.js): Ein älterer Stand muss alles neu laden (voll). Wer schon
  // ab 0 neu lädt, schickt die Nummer als „bereinigt“ mit und blättert ohne erneutes „voll“ weiter.
  const { rows: [b] } = await db.query('SELECT bis_nr FROM abgleich_bereinigt WHERE benutzer_id = $1', [ich])
  const bis = b ? Number(b.bis_nr) : 0
  if (seit > 0 && seit < bis && bereinigt < bis) return { aenderungen: [], stand: 0, mehr: false, voll: true, bereinigt: bis }
  const kopf = []
  for (const t of tabellen) {
    const { rows } = await db.query(`SELECT id, aenderung_nr, groesse FROM ${t} WHERE benutzer_id = $1 AND aenderung_nr > $2 ORDER BY aenderung_nr LIMIT $3`, [ich, seit, grenze + 1])
    for (const r of rows) kopf.push({ t, id: r.id, nr: Number(r.aenderung_nr), byte: r.groesse })
  }
  kopf.sort((a, b) => a.nr - b.nr)
  // Seite: die kleinsten Nummern über alle Tabellen. Hatte eine Tabelle mehr als grenze Zeilen, liegen ihre übrigen hinter
  // der letzten gelieferten Nummer (eine Seite hat höchstens grenze Zeilen); bei „mehr“ fragt die App mit dem Stand weiter.
  let n = 0, byte = 0
  while (n < kopf.length && n < grenze && (n === 0 || byte + kopf[n].byte <= GRENZEN.seiteByte)) byte += kopf[n++].byte
  const seite = kopf.slice(0, n)
  const jeTabelle = new Map()
  for (const k of seite) { if (!jeTabelle.has(k.t)) jeTabelle.set(k.t, []); jeTabelle.get(k.t).push(k.id) }
  const alle = []
  for (const [t, ids] of jeTabelle) {
    const { rows } = await db.query(`SELECT * FROM ${t} WHERE benutzer_id = $1 AND id = ANY($2)`, [ich, ids])
    alle.push(...rows.map(z => ausgabe(t, z)))
  }
  alle.sort((a, b) => a.aenderung_nr - b.aenderung_nr)
  // Stand: bis zur letzten Nummer der Seite ist alles da. Auf der letzten Seite mindestens die Nummer, bis zu der Grabsteine
  // entfernt sind: Sonst läge der neue Stand gleich wieder davor, und die nächste Antwort wäre wieder „voll“.
  const mehr = n < kopf.length
  return { aenderungen: alle, stand: mehr ? seite.at(-1).nr : Math.max(seit, bis, seite.at(-1)?.nr ?? 0), mehr }
}

const ZEILE = {
  type: 'object', properties: {
    tabelle: { type: 'string' }, id: { type: 'string' }, version: { type: 'integer' }, aenderung_nr: { type: 'integer' },
    geloescht: { type: 'boolean' }, geaendert_geraet: { type: ['string', 'null'] }, daten: { type: 'object', additionalProperties: true }
  }
}

export default async function (app) {
  const { pool } = app

  app.post('/abgleich', {
    bodyLimit: 4 * 1024 * 1024,
    config: { packen: true, rateLimit: { max: 120, timeWindow: '1 minute' } },
    schema: {
      body: { type: 'object', required: ['seit', 'aenderungen'], additionalProperties: false, properties: {
        seit: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER }, bereinigt: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER }, benutzer_id: UUID,
        aenderungen: { type: 'array', maxItems: 300, items: { type: 'object', required: ['tabelle', 'id'], additionalProperties: false, properties: {
          tabelle: { enum: NAMEN }, id: UUID, version_basis: { type: ['integer', 'null'], minimum: 0 },
          daten: { type: ['object', 'null'] }, geaendert_geraet: { ...ZEIT, type: ['string', 'null'] }, geloescht: { type: 'boolean' } } } } } },
      response: { 200: { type: 'object', properties: {
        ergebnisse: { type: 'array', items: { type: 'object', properties: {
          tabelle: { type: 'string' }, id: { type: 'string' }, status: { type: 'string' }, fehler: { type: 'string' }, gewinner: { enum: ['geraet', 'server'] }, zeile: { ...ZEILE, type: ['object', 'null'] } } } },
        aenderungen: { type: 'array', items: ZEILE }, stand: { type: 'integer' }, mehr: { type: 'boolean' }, voll: { type: 'boolean' }, bereinigt: { type: 'integer' }, konflikte: { type: 'integer' } } } }
    }
  }, grosseAntwort(async (req) => {
    const ich = req.benutzer.id
    const { seit, aenderungen } = req.body
    // Die Daten auf dem Gerät gehören einem anderen Konto als die Sitzung: nichts schreiben (Wechsel des Kontos am selben Gerät).
    if (req.body.benutzer_id && req.body.benutzer_id !== ich) throw new Fehler(409, 'abgleich.anderes_konto')
    const doppelt = new Set()
    for (const e of aenderungen) { const k = e.tabelle + ':' + e.id; if (doppelt.has(k)) throw new Fehler(400, 'fehler.eingabe'); doppelt.add(k) }
    return fuerPerson(pool, ich, async (c) => {
      const ergebnisse = await korbSchreiben(c, req, ich, aenderungen)
      const r = await aenderungenLesen(c, ich, seit, GRENZE, NAMEN, req.body.bereinigt || 0)
      const { rows: [k] } = await c.query('SELECT count(*)::int AS n FROM abgleich_konflikt WHERE benutzer_id = $1 AND gesehen_am IS NULL', [ich])
      return { ergebnisse, ...r, konflikte: k.n }
    })
  }))

  // Unterlegene Fassungen zum Ansehen im Verlauf: die neuesten, höchstens 100 und KONFLIKTE_BYTE (mindestens eine); die App lädt
  // nach „gesehen“ neu und bekommt dann die nächsten.
  app.get('/ich/konflikte', {
    config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
    schema: { response: { 200: { type: 'array', items: { type: 'object', properties: {
      id: { type: 'string' }, tabelle: { type: 'string' }, zeile_id: { type: 'string' }, gewinner: { type: 'string' },
      unterlegen: { type: 'object', additionalProperties: true }, unterlegen_geloescht: { type: 'boolean' },
      unterlegen_geraet: { type: ['string', 'null'], format: 'date-time' }, erstellt_am: { type: 'string', format: 'date-time' } } } } } }
  }, grosseAntwort(async (req) => (await pool.query(
    `SELECT id, tabelle, zeile_id, gewinner, unterlegen, unterlegen_geloescht, unterlegen_geraet, erstellt_am FROM (
       SELECT k.*, octet_length(unterlegen::text) AS byte, sum(octet_length(unterlegen::text)) OVER (ORDER BY erstellt_am DESC, id DESC) AS bis_hier
         FROM abgleich_konflikt k WHERE benutzer_id = $1 AND gesehen_am IS NULL ORDER BY erstellt_am DESC, id DESC LIMIT 100) x
      WHERE bis_hier - byte < $2 ORDER BY erstellt_am DESC, id DESC`, [req.benutzer.id, GRENZEN.ansicht.byte])).rows))

  app.post('/ich/konflikte/gesehen', {
    schema: { body: { type: 'object', required: ['ids'], additionalProperties: false, properties: { ids: { type: 'array', maxItems: 100, items: UUID } } } }
  }, async (req) => {
    await pool.query('UPDATE abgleich_konflikt SET gesehen_am = now() WHERE benutzer_id = $1 AND id = ANY($2) AND gesehen_am IS NULL', [req.benutzer.id, req.body.ids])
    return { ok: true }
  })

  app.get('/messarten', { schema: { response: { 200: { type: 'object', additionalProperties: { type: 'string' } } } } }, async () => MESSWERTE)

  // Admins sehen Profil, Fortschritt und Trainingsdaten aller Benutzer (Anforderungen „Admin sieht alles“); jeder Blick steht im Protokoll.
  app.get('/benutzer/:id/daten', {
    config: { recht: 'admin', packen: true },
    schema: { params: { type: 'object', required: ['id'], properties: { id: UUID } } }
  }, async (req) => {
    const id = req.params.id
    if (!(await pool.query('SELECT 1 FROM benutzer WHERE id = $1', [id])).rowCount) throw new Fehler(404, 'benutzer.unbekannt')
    const ergebnis = { anzahl: {} }
    for (const t of NAMEN) {
      // je Tabelle die neuesten Zeilen bis GRENZEN.ansicht (Zahl und Byte, mindestens eine; Prüfbericht S3), anzahl nennt alle
      const { rows } = await pool.query(`SELECT * FROM (SELECT t.*, sum(groesse) OVER (ORDER BY aenderung_nr DESC) AS bis_hier FROM ${t} t
          WHERE benutzer_id = $1 AND geloescht_am IS NULL ORDER BY aenderung_nr DESC LIMIT $2) x WHERE bis_hier - groesse < $3 ORDER BY aenderung_nr DESC`,
      [id, GRENZEN.ansicht.zeilen, GRENZEN.ansicht.byte])
      ergebnis[t] = rows.map(z => ausgabe(t, z))
      ergebnis.anzahl[t] = (await pool.query(`SELECT count(*)::int AS n FROM ${t} WHERE benutzer_id = $1 AND geloescht_am IS NULL`, [id])).rows[0].n
    }
    ergebnis.konflikte = (await pool.query(`SELECT id, tabelle, zeile_id, gewinner, unterlegen, unterlegen_geloescht, erstellt_am, gesehen_am FROM (
        SELECT k.*, octet_length(unterlegen::text) AS byte, sum(octet_length(unterlegen::text)) OVER (ORDER BY erstellt_am DESC, id DESC) AS bis_hier
          FROM abgleich_konflikt k WHERE benutzer_id = $1 ORDER BY erstellt_am DESC, id DESC LIMIT 200) x
      WHERE bis_hier - byte < $2 ORDER BY erstellt_am DESC, id DESC`, [id, GRENZEN.ansicht.byte])).rows
    await protokoll(pool, req.benutzer.id, 'benutzer.daten_angesehen', id)
    return ergebnis
  })
}
